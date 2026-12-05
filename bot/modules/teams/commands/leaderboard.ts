import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, replyRaw } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { requireCompetition } from '../lib/guard.ts';
import { leaderboardView } from '../lib/views.ts';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('Team and player standings'),

  async execute(interaction) {
    const data = await requireCompetition(interaction);
    if (!data) return;

    const lb = await teamsApi.leaderboard(data.competition.id);
    return replyRaw(interaction, leaderboardView(lb.competition, lb.teams, lb.players));
  },
});
