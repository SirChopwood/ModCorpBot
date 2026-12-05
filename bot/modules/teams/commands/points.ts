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
    .addStringOption((o) => o.setName('reason').setDescription('Why').setMaxLength(200)),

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

    // A player's points go to their team, so the team option only counts when no player is given.
    const member = interaction.options.getMember('user');
    const guildMember = member && 'displayName' in member ? member : null;

    const { team } = await teamsApi.points(data.competition.id, {
      amount,
      teamId: user ? undefined : teamId,
      user: user ? userRef(user, guildMember) : undefined,
      reason: interaction.options.getString('reason') ?? undefined,
      by: interaction.user.id,
    });

    const who = user ? `<@${user.id}> (${team.name})` : team.name;
    const body = amount > 0
      ? __('%1 points to %2. %3 now has %4.', String(amount), who, team.name, String(team.points))
      : __('%1 points from %2. %3 now has %4.', String(-amount), who, team.name, String(team.points));

    return reply(interaction, 'success', { body, colour: team.colour });
  },
});
