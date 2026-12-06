import type { RepliableInteraction } from 'discord.js';
import { userRef, type ModuleContext } from '../../../src/sdk.ts';
import { teamsApi } from './client.ts';

/**
 * Players who were given a team's role by hand, before the bot tracked them, are put on that
 * team the first time they use the bot: any command, button, menu or modal. Players already on
 * a team stay where they are, and anyone holding more than one team's role is left alone, since
 * there is no telling which team they belong to.
 */

/** How long a server's team roles are remembered before asking the website again. */
const ROLES_TTL_MS = 60_000;

/**
 * How long an interaction waits for the placement. Past this the handler goes ahead and the
 * placement finishes in the background, so a slow website never holds up a button.
 */
const WAIT_MS = 1_500;

interface GuildRoles {
  competitionId: number | null;
  /** Team role ID → team ID. */
  teams: Map<string, number>;
  fetchedAt: number;
}

const rolesByGuild = new Map<string, GuildRoles>();

/** "competitionId:userId" for players already checked, so each is sent to the website once. */
const checked = new Set<string>();

/** Placements in flight, so a player clicking twice quickly is only sent once. */
const pending = new Map<string, Promise<void>>();

async function guildRoles(guildId: string) {
  const cached = rolesByGuild.get(guildId);
  if (cached && Date.now() - cached.fetchedAt < ROLES_TTL_MS) return cached;

  const { competition, teams } = await teamsApi.competition(guildId);
  const roles: GuildRoles = {
    competitionId: competition?.status === 'active' ? competition.id : null,
    teams: new Map(teams.filter((t) => t.roleId).map((t) => [t.roleId!, t.id])),
    fetchedAt: Date.now(),
  };

  rolesByGuild.set(guildId, roles);
  return roles;
}

/** The member's role IDs. Interaction members are full GuildMembers or raw API data, depending on the cache. */
function roleIds(interaction: RepliableInteraction): string[] {
  const member = interaction.member;
  if (!member) return [];

  return Array.isArray(member.roles) ? member.roles : [...member.roles.cache.keys()];
}

async function place(interaction: RepliableInteraction, guildId: string) {
  const roles = await guildRoles(guildId);
  if (!roles.competitionId || !roles.teams.size) return;

  const key = `${roles.competitionId}:${interaction.user.id}`;
  if (checked.has(key)) return;

  const held = roleIds(interaction)
    .map((id) => roles.teams.get(id))
    .filter((teamId): teamId is number => teamId !== undefined);

  // No team role (they sign up as normal) or several (ambiguous): nothing to do. Not marked as
  // checked, so someone given a team role later is still placed; this costs no website call.
  if (held.length !== 1) return;

  const user = userRef(interaction.user, interaction.member as never);
  await teamsApi.roleJoin(roles.competitionId, user, held[0]!);
  checked.add(key);
}

/** The teams module's beforeInteraction hook. */
export async function autoPlace(interaction: RepliableInteraction, log: ModuleContext['log']) {
  const guildId = interaction.guildId;
  if (!guildId || interaction.user.bot) return;

  const id = `${guildId}:${interaction.user.id}`;
  let job = pending.get(id);

  if (!job) {
    // Logged here rather than thrown, since it may finish after the interaction has moved on.
    job = place(interaction, guildId)
      .catch((error) => log.warn('Could not place a role holder on their team', { user: interaction.user.id, error }))
      .finally(() => pending.delete(id));
    pending.set(id, job);
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<void>((resolve) => (timer = setTimeout(resolve, WAIT_MS)));

  try {
    await Promise.race([job, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Forgets cached roles and checked players, such as after teams change or a competition starts. */
export function resetAutoPlace(guildId?: string) {
  if (guildId) rolesByGuild.delete(guildId);
  else rolesByGuild.clear();

  checked.clear();
}
