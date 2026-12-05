import { SlashCommandBuilder } from 'discord.js';
import { api, config, defineCommand, reply, __ } from '../../../src/sdk.ts';
import { failed, isEnabledFor, modules, reloadModule } from '../../../src/core/loader.ts';

const moduleOption = (o: import('discord.js').SlashCommandStringOption) => o
  .setName('name')
  .setDescription('Module name')
  .setRequired(true)
  .setAutocomplete(true);

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('module')
    .setDescription('Manage bot modules')
    .addSubcommand((s) => s
      .setName('list')
      .setDescription('List modules and whether they are on here'))
    .addSubcommand((s) => s
      .setName('enable')
      .setDescription('Turn a module on in this server')
      .addStringOption(moduleOption))
    .addSubcommand((s) => s
      .setName('disable')
      .setDescription('Turn a module off in this server')
      .addStringOption(moduleOption))
    .addSubcommand((s) => s
      .setName('reload')
      .setDescription('Reload a module from disk without restarting')
      .addStringOption(moduleOption)),

  permission: 'core.modules',

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();

    // Failed modules are offered too, so they can be reloaded after a fix.
    const allNames = new Set([...modules.keys(), ...failed.keys()]);
    const names = [...allNames]
      .filter((n) => n.includes(typed))
      .slice(0, 25);

    await interaction.respond(names.map((n) => ({ name: n, value: n })));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId!;

    if (sub === 'list') {
      const loadedLines = [...modules.values()].map((m) => {
        const state = isEnabledFor(guildId, m.def.name) ? __('enabled') : __('disabled');
        return `**${m.def.name}** (${state}): ${m.def.description}`;
      });
      const failedLines = [...failed.entries()].map(([name, why]) => `**${name}** (${__('failed')}): ${why}`);

      const items = [...loadedLines, ...failedLines];
      return reply(interaction, 'info', { title: __('Modules'), body: items.join('\n') }, { ephemeral: true });
    }

    const name = interaction.options.getString('name', true);

    if (sub === 'reload') {
      const result = await reloadModule(name);

      if (result.ok) {
        return reply(interaction, 'success', { body: __('Reloaded %1.', name) }, { ephemeral: true });
      }
      return reply(interaction, 'error', { body: __('Could not reload %1: %2', name, result.error ?? '') });
    }

    // enable / disable
    if (!modules.has(name)) {
      return reply(interaction, 'error', { body: __('There is no loaded module called %1.', name) });
    }
    if (name === 'core') {
      return reply(interaction, 'error', { body: __('The core module cannot be turned off.') });
    }

    const enabled = sub === 'enable';
    await api.put(`/guilds/${guildId}/modules/${name}`, { enabled });
    await config.load();

    if (enabled) {
      await reply(interaction, 'success', { body: __('%1 is now on in this server.', name) });
      return;
    }

    // Modules that depend on this one switch off with it.
    const dependents = [...modules.values()]
      .filter((m) => m.def.dependencies?.includes(name))
      .map((m) => m.def.name);

    let body = __('%1 is now off in this server.', name);
    if (dependents.length) body += ` ${__('Also off because they depend on it: %1.', dependents.join(', '))}`;

    await reply(interaction, 'success', { body });
  },
});
