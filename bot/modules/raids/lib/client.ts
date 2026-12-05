import { api } from '../../../src/sdk.ts';
import type { RaidOverlay, RaidSnapshot, RaidStatus } from './types.ts';

/** Typed calls to the website's Raids API. */

export interface Raid {
  id: number;
  guildId: string;
  competitionId: number;
  eventRunId: number;
  status: RaidStatus;
  snapshot: RaidSnapshot;
  state: Record<string, unknown>;
  overlay: RaidOverlay | null;
}

export interface PlayerResult {
  userId: string;
  teamId: number;
  option: number;
  roll: number | null;
  total: number | null;
  passed: boolean | null;
  discordId: string | null;
  displayName: string;
}

export interface RoundResults {
  players: PlayerResult[];
  teams: Record<string, { passes: number; fails: number }>;
}

export interface RaidFinish {
  results: { total: number; totalPasses: number; players: number; byTeam: Record<string, number> };
}

type Refusal<R extends string> = { accepted: false; reason: R };

export const raidsApi = {
  list: (guildId: string) =>
    api.get<{ id: number; name: string }[]>(`/guilds/${guildId}/raids`),

  start: (contentId: number, eventRunId: number, by?: string) =>
    api.post<Raid>('/raids', { contentId, eventRunId, by }),

  get: (id: number) =>
    api.get<Raid>(`/raids/${id}`),

  save: (id: number, patch: { state?: Record<string, unknown>; overlay?: RaidOverlay | null; cancel?: boolean }) =>
    api.request<Raid>('PATCH', `/raids/${id}`, patch),

  pickClass: (id: number, user: unknown, classId: number) =>
    api.post<{ accepted: true; className: string } | Refusal<'closed' | 'no-team'>>(`/raids/${id}/players`, { user, classId }),

  choose: (id: number, user: unknown, encounter: number, round: number, option: number) =>
    api.post<{ accepted: true } | Refusal<'closed' | 'no-class' | 'resolved'>>(`/raids/${id}/choices`, { user, encounter, round, option }),

  resolve: (id: number, encounter: number, round: number) =>
    api.post<RoundResults>(`/raids/${id}/resolve`, { encounter, round }),

  results: (id: number, encounter: number, round: number) =>
    api.get<RoundResults>(`/raids/${id}/results?encounter=${encounter}&round=${round}`),

  finish: (id: number) =>
    api.post<RaidFinish>(`/raids/${id}/finish`, {}),
};
