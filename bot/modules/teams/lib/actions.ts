import { api, config, isEnabledFor, __, type ModuleContext } from '../../../src/sdk.ts';
import { teamsApi } from './client.ts';
import { createLoggerFor } from './shared.ts';
import { startEvent } from './runner.ts';
import { boardView, leaderboardView, sendableChannel } from './views.ts';
import { MessageFlags } from 'discord.js';

/** Website buttons (post board, start event) arrive as queued actions. Checked whenever the config revision changes. */

interface Action {
  id: number;
  guildId: string;
  type: string;
  payload: Record<string, unknown>;
}

const log = createLoggerFor('actions');

/** Actions other modules handle, such as 'raids.start'. The handler returns a short result message. */
const extraHandlers = new Map<string, (guildId: string, payload: Record<string, unknown>) => Promise<string>>();

export function registerActionHandler(type: string, handler: (guildId: string, payload: Record<string, unknown>) => Promise<string>) {
  extraHandlers.set(type, handler);
}

export function unregisterActionHandler(type: string) {
  extraHandlers.delete(type);
}

let ctx: ModuleContext | null = null;
let busy = false;
/** A change arrived while a poll was running, so poll again once it finishes. */
let pollAgain = false;

const onChanged = () => void poll();

export function startActions(moduleCtx: ModuleContext) {
  ctx = moduleCtx;
  config.on('changed', onChanged);
  void poll();
}

export function stopActions() {
  config.off('changed', onChanged);
  ctx = null;
}

async function poll() {
  if (!ctx) return;
  if (busy) {
    pollAgain = true;
    return;
  }
  busy = true;
  pollAgain = false;

  try {
    const queued = await api.get<Action[]>('/actions');
    const actions = queued.filter((a) => a.type.startsWith('teams.') || extraHandlers.has(a.type));

    for (const a of actions) {
      let status: 'done' | 'failed' = 'done';
      let result = '';

      try {
        if (!ctx.client.guilds.cache.has(a.guildId)) throw new Error(__('The bot is not in that server.'));
        if (!isEnabledFor(a.guildId, 'teams')) throw new Error(__('Teams is off in this server.'));
        result = await handle(a);
      } catch (error) {
        status = 'failed';
        result = error instanceof Error ? error.message : String(error);
      }

      await api.post(`/actions/${a.id}`, { status, result });

      const detail = result ? ` (${result})` : '';
      log.action(`${a.type} in ${a.guildId}: ${status}${detail}`);
    }
  } catch (error) {
    log.warn('Could not check website actions', { error });
  } finally {
    busy = false;
  }

  if (pollAgain) void poll();
}

/** Posts the signup board or leaderboard in a server's configured channel. Used by actions and commands. */
export async function postBoard(guildId: string, kind: 'board' | 'leaderboard', channelId?: string) {
  const s = ctx!.settings<{ boardChannel: string; eventChannel: string }>(guildId);
  const channel = await sendableChannel(ctx!.client, channelId ?? (s.boardChannel || s.eventChannel));
  if (!channel) throw new Error(__('Set a board channel in the Teams settings on the website first.'));

  const { competition, teams } = await teamsApi.competition(guildId);
  if (!competition) throw new Error(__('There is no active competition.'));

  let view;
  if (kind === 'board') {
    view = boardView(competition, teams);
  } else {
    const lb = await teamsApi.leaderboard(competition.id);
    view = leaderboardView(lb.competition, lb.teams, lb.players);
  }

  await channel.send({ components: [view], flags: MessageFlags.IsComponentsV2 });

  const channelName = 'name' in channel ? String(channel.name) : channel.id;
  return __('Posted in #%1.', channelName);
}

async function handle(a: Action): Promise<string> {
  const extra = extraHandlers.get(a.type);
  if (extra) return extra(a.guildId, a.payload);

  switch (a.type) {
    case 'teams.board':
      return postBoard(a.guildId, 'board');

    case 'teams.leaderboard':
      return postBoard(a.guildId, 'leaderboard');

    case 'teams.event': {
      const type = typeof a.payload.type === 'string' ? a.payload.type : undefined;

      // "Run now" on a content row sends the entry's id.
      const contentId = Number(a.payload.contentId) || undefined;

      const r = await startEvent(a.guildId, { type, contentId });
      if (!r.ok) throw new Error(r.reason);
      return __('Started %1.', r.type);
    }

    default:
      throw new Error(__('Unknown action.'));
  }
}
