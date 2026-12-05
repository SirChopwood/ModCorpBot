import type { ChatInputCommandInteraction } from 'discord.js';
import { hasPermission, reply, __ } from '../../../src/sdk.ts';
import { teamsApi } from './client.ts';

/** Commands mix open and staff subcommands, so staff ones check their key here. Returns false after replying. */
export async function requireKey(interaction: ChatInputCommandInteraction, key: string) {
  const actor = { userId: interaction.user.id, guildId: interaction.guildId, member: interaction.member };
  if (hasPermission(actor, key)) return true;

  await reply(interaction, 'error', { title: __('Not allowed'), body: __('You do not have permission to do that.') });
  return false;
}

/** The active competition, or a friendly error reply and null. */
export async function requireCompetition(interaction: ChatInputCommandInteraction) {
  const data = await teamsApi.competition(interaction.guildId!);

  if (!data.competition) {
    await reply(interaction, 'error', { body: __('There is no active competition. Start one with /competition start.') });
    return null;
  }

  return data as { competition: NonNullable<typeof data.competition>; teams: typeof data.teams };
}

/** Autocomplete for team options. */
export async function teamChoices(guildId: string, typed: string) {
  const { teams } = await teamsApi.competition(guildId);
  const search = typed.toLowerCase();

  return teams
    .filter((t) => t.name.toLowerCase().includes(search))
    .slice(0, 25)
    .map((t) => ({ name: t.name, value: t.id }));
}
