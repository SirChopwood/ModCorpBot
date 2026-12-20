import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, userRef, __ } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { requireCompetition, teamChoices } from '../lib/guard.ts';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('points')
    .setDescription('Give or take points')
    .addIntegerOption((o) => o
      .setName('amount')
      .setDescription('Points (negative to take away)')
      .setRequired(true)
      .setMinValue(-100000)
      .setMaxValue(100000))
    .addUserOption((o) => o.setName('user').setDescription('A player (points go to their team)'))
    .addIntegerOption((o) => o.setName('team').setDescription('Or a team').setAutocomplete(true))
    .addStringOption((o) => o.setName('reason').setDescription('Why').setMaxLength(200))
    .addStringOption((o) => o
      .setName('when')
      .setDescription('Backdate it: YYYY-MM-DD HH:MM in UTC, or a Discord timestamp')
      .setMaxLength(40)),

  permission: 'teams.points',

  async autocomplete(interaction) {
    const typed = String(interaction.options.getFocused());
    await interaction.respond(await teamChoices(interaction.guildId!, typed));
  },

  async execute(interaction) {
    const data = await requireCompetition(interaction);
    if (!data) return;

    const amount = interaction.options.getInteger('amount', true);
    const user = interaction.options.getUser('user');
    const teamId = interaction.options.getInteger('team');

    if (!user && !teamId) return reply(interaction, 'error', { body: __('Choose a player or a team.') });
    if (amount === 0) return reply(interaction, 'error', { body: __('Amount cannot be 0.') });

    const whenText = interaction.options.getString('when');
    const at = whenText ? parseWhen(whenText) : undefined;
    if (at === null) {
      return reply(interaction, 'error', { body: __('Could not read that date. Use YYYY-MM-DD HH:MM (UTC) or a Discord timestamp.') });
    }
    if (at !== undefined && at > Date.now()) {
      return reply(interaction, 'error', { body: __('The date cannot be in the future.') });
    }

    // A player's points go to their team, so the team option only counts when no player is given.
    const member = interaction.options.getMember('user');
    const guildMember = member && 'displayName' in member ? member : null;

    const { team } = await teamsApi.points(data.competition.id, {
      amount,
      teamId: user ? undefined : teamId,
      user: user ? userRef(user, guildMember) : undefined,
      reason: interaction.options.getString('reason') ?? undefined,
      by: interaction.user.id,
      at,
    });

    const who = user ? `<@${user.id}> (${team.name})` : team.name;
    let body = amount > 0
      ? __('%1 points to %2. %3 now has %4.', String(amount), who, team.name, String(team.points))
      : __('%1 points from %2. %3 now has %4.', String(-amount), who, team.name, String(team.points));
    if (at !== undefined) body += '\n' + __('Backdated to %1.', `<t:${Math.floor(at / 1000)}:f>`);

    return reply(interaction, 'success', { body, colour: team.colour });
  },
});

/**
 * Reads a backdate as ms since the epoch: a Discord timestamp (<t:1700000000:f>), Unix seconds,
 * or YYYY-MM-DD with an optional HH:MM, taken as UTC. Null when it cannot be read.
 */
function parseWhen(text: string): number | null {
  const trimmed = text.trim();

  const unix = trimmed.match(/^<t:(\d+)(?::[a-zA-Z])?>$/) ?? trimmed.match(/^(\d{9,11})$/);
  if (unix) return Number(unix[1]) * 1000;

  const date = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (!date) return null;

  const [, y, mo, d, h = '0', mi = '0'] = date;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi));
  // Date.UTC rolls 2026-02-31 over into March; refuse that rather than guess.
  const check = new Date(ms);
  if (check.getUTCMonth() !== Number(mo) - 1 || check.getUTCDate() !== Number(d) || Number(h) > 23 || Number(mi) > 59) return null;

  return ms;
}
