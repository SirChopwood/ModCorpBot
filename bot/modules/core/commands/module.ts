import { SlashCommandBuilder } from 'discord.js';
import { api, config, defineCommand, reply, __ } from '../../../src/sdk.ts';
import { failed, isEnabledFor, modules, reloadModule } from '../../../src/core/loader.ts';

const moduleOption = (o: import('discord.js').SlashCommandStringOption) =>
  o.setName('name').setDescription('Module name').setRequired(true).setAutocomplete(true);

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('module')
    .setDescription('Manage bot modules')
    .addSubcommand((s) => s.setName('list').setDescription('List modules and whether they are on here'))
    .addSubcommand((s) => s.setName('enable').setDescription('Turn a module on in this server').addStringOption(moduleOption))
    .addSubcommand((s) => s.setName('disable').setDescription('Turn a module off in this server').addStringOption(moduleOption))
    .addSubcommand((s) => s.setName('reload').setDescription('Reload a module from disk without restarting').addStringOption(moduleOption)),
  permission: 'core.modules',
  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();
    const names = [...new Set([...modules.keys(), ...failed.keys()])].filter((n) => n.includes(typed)).slice(0, 25);
    await interaction.respond(names.map((n) => ({ name: n, value: n })));
  },
  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId!;

    if (sub === 'list') {
      const items = [
        ...[...modules.values()].map((m) => `${isEnabledFor(guildId, m.def.name) ? '🟢' : '⚪'} **${m.def.name}**: ${m.def.description}`),
        ...[...failed.entries()].map(([name, why]) => `🔴 **${name}**: ${why}`),
      ];
      return reply(interaction, 'info', { title: __('Modules'), body: items.join('\n') }, { ephemeral: true });
    }

    const name = interaction.options.getString('name', true);

    if (sub === 'reload') {
      const result = await reloadModule(name);
      return result.ok
        ? reply(interaction, 'success', { body: __('Reloaded %1.', name) }, { ephemeral: true })
        : reply(interaction, 'error', { body: __('Could not reload %1: %2', name, result.error ?? '') });
    }

    if (!modules.has(name)) return reply(interaction, 'error', { body: __('There is no loaded module called %1.', name) });
    if (name === 'core') return reply(interaction, 'error', { body: __('The core module cannot be turned off.') });

    const enabled = sub === 'enable';
    await api.put(`/guilds/${guildId}/modules/${name}`, { enabled });
    await config.load();
    const dependents = [...modules.values()].filter((m) => m.def.dependencies?.includes(name)).map((m) => m.def.name);
    await reply(interaction, 'success', {
      body: enabled
        ? __('%1 is now on in this server.', name)
        : __('%1 is now off in this server.', name) + (dependents.length ? ` ${__('Also off because they depend on it: %1.', dependents.join(', '))}` : ''),
    });
  },
});
