import { api } from '../../../src/sdk.ts';

/** Typed calls to the website's Teams API. */

export interface Competition {
  id: number;
  guildId: string;
  name: string;
  status: 'active' | 'ended';
  signupsOpen: boolean;
  autoEvents: boolean;
  eventInterval: number;
  eventJitter: number;
  quietStart: number | null;
  quietEnd: number | null;
}

export interface Team {
  id: number;
  name: string;
  colour: number;
  roleId: string | null;
  channelId: string | null;
  imageLarge: string | null;
  imageSmall: string | null;
  points: number;
  members: number;
}

export interface Player {
  userId: string;
  displayName: string;
  discordId: string | null;
  teamId: number;
  points: number;
}

export interface Content {
  id: number;
  type: string;
  data: Record<string, unknown>;
  reward: number;
  credit?: string | null;
}

export interface Run {
  id: number;
  competitionId: number;
  type: string;
  contentId: number | null;
  status: 'announced' | 'open' | 'closed' | 'finished' | 'cancelled';
  opensAt: string | null;
  closesAt: string | null;
  state: Record<string, unknown>;
}

export interface RunResults {
  answered: number;
  correct: number;
  reward: number;
  byTeam: Record<string, number>;
  winners: {
    discordId: string | null;
    displayName: string;
    teamId: number;
    amount: number;
  }[];
}

interface AnswerResult {
  accepted: boolean;
  reason: 'closed' | 'no-team' | 'already-answered' | null;
  teamId?: number;
  answered?: number;
}

type Body = Record<string, unknown>;

/** How a quick event is scored; see ScoringMode in the website's schema. */
export type ScoringMode = 'share' | 'first' | 'points';

/** Extras for an answer from an interactive event. */
export interface AnswerOptions {
  /** Points earned, for events scored in 'points' mode. */
  points?: number;
  /** Overwrite the player's earlier answer instead of being turned away. */
  replace?: boolean;
}

export const teamsApi = {
  // Competitions and teams

  competition: (guildId: string) =>
    api.get<{ competition: Competition | null; teams: Team[] }>(`/guilds/${guildId}/competition`),

  createCompetition: (guildId: string, name: string, by?: string) =>
    api.post<{ competition: Competition }>(`/guilds/${guildId}/competition`, { name, by }),

  updateCompetition: (id: number, patch: Body) =>
    api.request<{ competition: Competition; teams: Team[] }>('PATCH', `/competitions/${id}`, patch),

  addTeam: (id: number, team: Body) =>
    api.post<Team>(`/competitions/${id}/teams`, team),

  updateTeam: (teamId: number, team: Body) =>
    api.request<Team>('PATCH', `/teams/${teamId}`, team),

  // Players and points

  join: (id: number, user: unknown) =>
    api.post<{ team: Team; alreadyMember: boolean }>(`/competitions/${id}/join`, { user }),

  move: (id: number, user: unknown, teamId: number, by: string) =>
    api.post<{ team: Team; previous: Team | null }>(`/competitions/${id}/move`, { user, teamId, by }),

  roleJoin: (id: number, user: unknown, teamId: number) =>
    api.post<{ joined: boolean; teamId: number }>(`/competitions/${id}/role-join`, { user, teamId }),

  points: (id: number, body: Body) =>
    api.post<{ team: Team }>(`/competitions/${id}/points`, body),

  leaderboard: (id: number) =>
    api.get<{ competition: Competition; teams: Team[]; players: Player[] }>(`/competitions/${id}/leaderboard`),

  // Events

  nextContent: (guildId: string, type: string) =>
    api.get<Content>(`/guilds/${guildId}/content/${encodeURIComponent(type)}/next`),

  claimContent: (guildId: string, contentId: number) =>
    api.post<Content>(`/guilds/${guildId}/content-item/${contentId}/claim`, {}),

  lastRun: (guildId: string) =>
    api.get<{ startedAt: number | null }>(`/guilds/${guildId}/last-run`),

  createRun: (id: number, body: Body) =>
    api.post<Run>(`/competitions/${id}/runs`, body),

  updateRun: (runId: number, body: Body) =>
    api.request<Run>('PATCH', `/runs/${runId}`, body),

  answer: (runId: number, user: unknown, answer: string, correct: boolean, options: AnswerOptions = {}) =>
    api.post<AnswerResult>(`/runs/${runId}/answers`, { user, answer, correct, ...options }),

  /** The player's team in this run's competition, or null. */
  playerTeam: (runId: number, user: unknown) =>
    api.post<{ teamId: number | null }>(`/runs/${runId}/player`, { user }),

  finish: (runId: number, reward: number, mode: ScoringMode) =>
    api.post<{ results: RunResults; teams: Team[] }>(`/runs/${runId}/finish`, { reward, mode }),

  activeRuns: () =>
    api.get<{ run: Run; guildId: string }[]>('/runs/active'),
};
