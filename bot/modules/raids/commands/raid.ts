import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, __ } from '../../../src/sdk.ts';
import { raidsApi } from '../lib/client.ts';
import { startRaid } from '../lib/engine.ts';

/**
 * The raid option is a text option rather than an integer one: Discord refuses letters in an
 * integer option, so typing a raid's name would never reach the autocomplete.
 * Each suggestion's value is the raid's id; a typed name is matched by name when run.
 */
export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('raid')
    .setDescription('Team raids')
    .addSubcommand((s) => s
      .setName('start')
      .setDescription('Start a raid now. Cancel it with /event cancel.')
      .addStringOption((o) => o.setName('raid').setDescription('Which raid').setRequired(true).setAutocomplete(true))
      .addBooleanOption((o) => o.setName('here').setDescription('Run it only in this channel instead of the team channels'))),

  permission: 'raids.manage',

  async autocomplete(interaction) {
    const typed = String(interaction.options.getFocused()).toLowerCase();
    const raids = await raidsApi.list(interaction.guildId!);

    const choices = raids
      .filter((r) => r.name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((r) => ({ name: r.name.slice(0, 100), value: String(r.id) }));

    await interaction.respond(choices);
  },

  async execute(interaction) {
    const picked = interaction.options.getString('raid', true).trim();
    const raidId = await resolveRaidId(interaction.guildId!, picked);

    if (!raidId) return reply(interaction, 'error', { body: __('No raid called %1.', picked) });

    const result = await startRaid(interaction.guildId!, raidId, {
      channelId: interaction.options.getBoolean('here') ? interaction.channelId : undefined,
      by: interaction.user.id,
    });

    if (!result.ok) return reply(interaction, 'error', { body: result.reason });
    return reply(interaction, 'success', { body: __('Started %1.', result.name) });
  },
});

/** A suggestion gives the id; someone who typed without picking gives a name. */
async function resolveRaidId(guildId: string, picked: string) {
  const raids = await raidsApi.list(guildId);

  if (/^\d+$/.test(picked)) {
    const byId = raids.find((r) => r.id === Number(picked));
    if (byId) return byId.id;
  }

  return raids.find((r) => r.name.toLowerCase() === picked.toLowerCase())?.id ?? null;
}
