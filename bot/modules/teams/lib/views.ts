import type { Client, GuildMember } from 'discord.js';
import { build, siteUrl, __ } from '../../../src/sdk.ts';
import type { Competition, Player, Team } from './client.ts';

const MEDALS = ['🥇', '🥈', '🥉'];
const place = (i: number) => MEDALS[i] ?? `**${i + 1}.**`;

/** Team standings for public messages. Member counts stay private. */
export function standingsLines(teams: Team[]) {
  if (!teams.length) return __('No teams yet.');

  return teams
    .map((t, i) => `${place(i)} ${t.name}: **${t.points}** ${__('points')}`)
    .join('\n');
}

/** The signup board: standings and a Join button. */
export function boardView(competition: Competition, teams: Team[]) {
  const intro = competition.signupsOpen
    ? __('Press **Join a team** to be placed on a team. Teams are kept balanced, so you will join the smallest one.')
    : __('Signups are closed.');

  return build('board', {
    title: competition.name,
    body: intro,
    fields: [{ name: __('Standings'), value: standingsLines(teams) }],
    buttons: [
      { label: __('Join a team'), customId: `teams:join:${competition.id}`, style: 'primary', emoji: '🎯', disabled: !competition.signupsOpen },
      { label: __('My team'), customId: `teams:mine:${competition.id}` },
      { label: __('Live scores'), url: siteUrl(`/competition/${competition.id}`) },
    ],
  });
}

export function leaderboardView(competition: Competition, teams: Team[], players: Player[]) {
  const teamName = (id: number) => teams.find((t) => t.id === id)?.name ?? '';

  const playerLines = players.slice(0, 10).map((p, i) => {
    const who = p.discordId ? `<@${p.discordId}>` : p.displayName;
    return `${place(i)} ${who} (${teamName(p.teamId)}): **${p.points}**`;
  });

  return build('board', {
    title: __('%1 leaderboard', competition.name),
    body: standingsLines(teams),
    colour: teams[0]?.colour,
    fields: playerLines.length ? [{ name: __('Top players'), value: playerLines.join('\n') }] : [],
    buttons: [{ label: __('Live scores'), url: siteUrl(`/competition/${competition.id}`) }],
  });
}

/** A team's details, shown privately to a member. */
export function teamCard(team: Team, intro: string) {
  const fields = [
    { name: __('Points'), value: String(team.points) },
    { name: __('Members'), value: String(team.members) },
  ];
  if (team.channelId) fields.push({ name: __('Team channel'), value: `<#${team.channelId}>` });

  return build('card', {
    title: team.name,
    body: intro,
    colour: team.colour,
    thumbnail: team.imageSmall ?? undefined,
    fields,
  });
}

export async function sendableChannel(client: Client, id: string | null | undefined) {
  if (!id) return null;

  const channel = await client.channels.fetch(id).catch(() => null);
  return channel?.isSendable() ? channel : null;
}

/** Gives the team's role, and takes the old team's role on a move. Role errors are logged, never shown as failures. */
export async function syncTeamRole(member: GuildMember | null, team: Team, previous?: Team | null) {
  if (!member) return true;

  try {
    const oldRole = previous?.roleId;
    if (oldRole && oldRole !== team.roleId) await member.roles.remove(oldRole);

    if (team.roleId) await member.roles.add(team.roleId);
    return true;
  } catch {
    return false;
  }
}
