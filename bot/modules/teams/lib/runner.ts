import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type ButtonInteraction,
  type Client,
  type Message,
  type MessageActionRowComponentBuilder,
  type ModalSubmitInteraction,
} from 'discord.js';
import { ApiError, build, isEnabledFor, reply as replyWith, siteUrl, userRef, __, type ModuleContext } from '../../../src/sdk.ts';
import { teamsApi, type Content, type Run, type RunResults, type Team } from './client.ts';
import { createPlay, playRows, type Play, type TeamInfo } from './play.ts';
import { eventType, eventTypeNames, type EventType } from './registry.ts';
import { createLoggerFor } from './shared.ts';
import { sendableChannel } from './views.ts';

/**
 * Runs quick team events: announce, open, close and score on the website, post results.
 * Everything a run needs is saved on the website as it happens, so a restart resumes where it left off.
 *
 * Each team plays in its own channel. Teams without one share the event channel from the Teams settings.
 * In question events players never learn whether they were right, and results show only their own
 * team's points, so nobody can pass answers to other teams.
 *
 * Interactive events (input: 'custom') get a `play` toolkit from play.ts and draw their own buttons;
 * this file only opens, redraws, closes and scores them.
 */

interface Settings {
  eventChannel: string;
  announceSeconds: number;
  answerSeconds: number;
}

/** One copy of the event message. teamId is null for the shared event channel. */
interface Post {
  channelId: string;
  messageId: string;
  teamId: number | null;
  /** The team's colour for its channel's messages. Missing on the shared channel and older events. */
  colour?: number | null;
}

interface Active {
  run: Run;
  guildId: string;
  type: EventType;
  content: Content;
  posts: Post[];
  opensAt: number;
  closesAt: number;

  /** The event's toolkit, holding its state (what prepare() returned). */
  play: Play;
  stopPlayTimers(): void;

  /** The open, close or retry timer. */
  timer?: NodeJS.Timeout;
  closing?: boolean;

  /** Batching for play.refresh() and play.save(). */
  refreshTimer?: NodeJS.Timeout;
  lastRefreshAt: number;
  saveTimer?: NodeJS.Timeout;
}

type Container = ReturnType<typeof build>;

const RETRY_MS = 15_000;

/** The shortest gap between redraws of the public message, to stay inside Discord's edit limits. */
const REFRESH_GAP_MS = 2_500;

/** How long play.save() waits to batch changes before saving. */
const SAVE_DELAY_MS = 3_000;

const MIN_OPEN_SECONDS = 10;
const DEFAULT_OPEN_SECONDS = 45;

const log = createLoggerFor('events');
const active = new Map<number, Active>();
const byGuild = new Map<string, number>();
let ctx: ModuleContext | null = null;
let resumeTimer: NodeJS.Timeout | undefined;

export async function startRunner(moduleCtx: ModuleContext) {
  ctx = moduleCtx;

  // Wait a moment so modules that add event types (they load after teams) have registered them.
  resumeTimer = setTimeout(() => {
    resume().catch((error) => log.error('Could not resume events', { error }));
  }, 5000);
}

export function stopRunner() {
  clearTimeout(resumeTimer);
  for (const a of active.values()) stopTimers(a);
  active.clear();
  byGuild.clear();
  ctx = null;
}

// ───────────── Long events ─────────────

/**
 * Long events, such as raids, run their own steps in another module. They share the runner's rules:
 * one event per server at a time, the scheduler waits while they run, /event cancel stops them,
 * and they resume after a restart.
 */
export interface LongEventHandle {
  label: string;
  cancel(): Promise<void>;
}

export interface LongEventType {
  name: string;
  /** Picks a saved run back up after a restart. Return false if it cannot continue, and it is cancelled. */
  resume(run: Run, guildId: string): Promise<boolean>;
}

const longTypes = new Map<string, LongEventType>();
const longRunning = new Map<string, LongEventHandle>();

/** Lets a module's long event resume after a restart. */
export function registerLongEventType(type: LongEventType) {
  longTypes.set(type.name, type);
}

/** Called from the module's teardown. */
export function unregisterLongEventType(name: string) {
  longTypes.delete(name);
}

/** True while any event, quick or long, is running in the server. */
export function isBusy(guildId: string) {
  return byGuild.has(guildId) || longRunning.has(guildId);
}

/** Takes the server's event slot for a long event. False if something is already running. */
export function claimLongEvent(guildId: string, handle: LongEventHandle) {
  if (isBusy(guildId)) return false;

  longRunning.set(guildId, handle);
  return true;
}

/** Frees the server's event slot, if this handle still holds it. */
export function releaseLongEvent(guildId: string, handle: LongEventHandle) {
  if (longRunning.get(guildId) === handle) longRunning.delete(guildId);
}

export function runningIn(guildId: string) {
  const id = byGuild.get(guildId);
  return id ? active.get(id) : undefined;
}

export function activeRun(runId: number) {
  return active.get(runId);
}

const client = (): Client => ctx!.client;
const settings = (guildId: string) => ctx!.settings<Settings & Record<string, unknown>>(guildId);
const unix = (ms: number) => Math.floor(ms / 1000);

function shuffle<T>(list: T[]) {
  return list
    .map((value) => [Math.random(), value] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, value]) => value);
}

const teamInfo = (teams: Team[]): TeamInfo[] => teams.map((t) => ({ id: t.id, name: t.name, colour: t.colour }));

// ───────────── Starting ─────────────

export type StartResult = { ok: true; runId: number; type: string } | { ok: false; reason: string };

const fail = (reason: string): StartResult => ({ ok: false, reason });

/** What to start: a type (or a random one), or one particular entry; and where. */
export interface StartOptions {
  type?: string;
  /** A particular entry, from "Run now" on the website. Its type comes with it. */
  contentId?: number;
  channelId?: string;
}

export async function startEvent(guildId: string, opts: StartOptions = {}): Promise<StartResult> {
  if (!ctx) return fail(__('The teams module is not running.'));
  if (isBusy(guildId)) return fail(__('An event is already running.'));

  // Claim the guild straight away, so two starts at once cannot both run (or both use up content).
  byGuild.set(guildId, -1);

  try {
    const result = await prepareAndPost(guildId, opts);
    if (!result.ok) byGuild.delete(guildId);
    return result;
  } catch (error) {
    byGuild.delete(guildId);
    throw error;
  }
}

/** How long the event stays open: the type's own duration, or the server's answer time. */
function openSeconds(type: EventType, content: Content, s: Settings) {
  const own = typeof type.duration === 'function' ? type.duration(content) : type.duration;
  const seconds = own ?? (Number(s.answerSeconds) || DEFAULT_OPEN_SECONDS);

  return Math.max(MIN_OPEN_SECONDS, seconds);
}

async function prepareAndPost(guildId: string, opts: StartOptions): Promise<StartResult> {
  const { competition, teams } = await teamsApi.competition(guildId);
  if (!competition) return fail(__('There is no active competition.'));
  if (!teams.length) return fail(__('The competition has no teams yet.'));

  const s = settings(guildId);
  const channels = await eventChannels(teams, s.eventChannel, opts.channelId);
  if (!channels.length) {
    return fail(__('Give each team a channel (with /team edit or on the website), or set an event channel in the Teams settings.'));
  }

  const picked = opts.contentId ? await pickEntry(guildId, opts.contentId) : await pickContent(guildId, opts.type);
  if (picked && 'error' in picked) return fail(picked.error);
  if (!picked) {
    return fail(opts.type
      ? __('There is no content for that event type yet. Add some on the website.')
      : __('There is no event content yet. Add some on the website.'));
  }

  const { type, content } = picked;
  const prep = type.prepare?.(content) ?? {};
  const opensAt = Date.now() + Math.max(0, Number(s.announceSeconds) || 0) * 1000;
  const closesAt = opensAt + openSeconds(type, content, s) * 1000;

  // The content is saved with the run, so a restart (or a later edit on the website) cannot change it mid-event.
  const run = await teamsApi.createRun(competition.id, {
    type: type.name,
    contentId: content.id,
    opensAt,
    closesAt,
    state: { content: contentSnapshot(content), prep, posts: [] },
  });

  const posts = await postEverywhere(run.id, channels, (colour) => announceView(type, opensAt, colour));
  if (!posts.length) {
    await teamsApi.updateRun(run.id, { status: 'cancelled' });
    return fail(__('The bot could not post in any event channel. Check its permissions there.'));
  }
  await teamsApi.updateRun(run.id, { state: { ...run.state, posts } });

  track({ run, guildId, type, content, prep, posts, opensAt, closesAt, teams: teamInfo(teams) });

  log.action(`Event ${type.name} #${run.id} started in ${guildId} (${posts.length} channel(s))`);
  return { ok: true, runId: run.id, type: type.label };
}

/** The parts of a content entry the run keeps. */
function contentSnapshot(content: Content): Content {
  return {
    id: content.id,
    type: content.type,
    data: content.data,
    reward: content.reward,
    credit: content.credit ?? null,
  };
}

/** Where to post: the given channel only, or each team's own channel plus the event channel for teams without one. */
async function eventChannels(teams: Team[], eventChannel: string, only?: string) {
  const targets: { channelId: string; teamId: number | null; colour: number | null }[] = [];

  if (only) {
    targets.push({ channelId: only, teamId: null, colour: null });
  } else {
    for (const team of teams) {
      if (team.channelId) targets.push({ channelId: team.channelId, teamId: team.id, colour: team.colour });
    }

    const someTeamHasNoChannel = teams.some((t) => !t.channelId);
    if (someTeamHasNoChannel && eventChannel) targets.push({ channelId: eventChannel, teamId: null, colour: null });
  }

  const resolved = await Promise.all(targets.map(async (t) => ({
    ...t,
    channel: await sendableChannel(client(), t.channelId),
  })));

  return resolved.filter((t) => t.channel !== null);
}

/** The requested type's next content, or a random type that has some. */
async function pickContent(guildId: string, typeName?: string) {
  const candidates = typeName ? [typeName] : shuffle(eventTypeNames());

  for (const name of candidates) {
    const type = eventType(name);
    if (!type) continue;

    try {
      const content = await teamsApi.nextContent(guildId, name);
      return { type, content };
    } catch (error) {
      const noContent = error instanceof ApiError && error.status === 404;
      if (!noContent) throw error;
    }
  }

  return null;
}

/** One particular entry, or a reason it can't run. */
async function pickEntry(guildId: string, contentId: number) {
  try {
    const content = await teamsApi.claimContent(guildId, contentId);

    const type = eventType(content.type);
    if (!type) return { error: __('That entry\'s event type is not loaded.') };

    return { type, content };
  } catch (error) {
    const gone = error instanceof ApiError && error.status === 404;
    if (gone) return { error: __('That entry no longer exists.') };
    throw error;
  }
}

/** Sends the announcement to every channel. A channel that fails is logged and skipped. */
async function postEverywhere(
  runId: number,
  channels: Awaited<ReturnType<typeof eventChannels>>,
  view: (colour: number | null) => Container,
) {
  const sent = await Promise.allSettled(channels.map(async (t) => {
    const message = await t.channel!.send({ components: [view(t.colour)], flags: MessageFlags.IsComponentsV2 });
    const post: Post = { channelId: t.channelId, messageId: message.id, teamId: t.teamId, colour: t.colour };
    return post;
  }));

  const posts: Post[] = [];

  for (const result of sent) {
    if (result.status === 'fulfilled') posts.push(result.value);
    else log.warn(`Could not post event #${runId} in a channel`, { error: result.reason });
  }

  return posts;
}

// ───────────── Tracking ─────────────

interface TrackOptions {
  run: Run;
  guildId: string;
  type: EventType;
  content: Content;
  prep: Record<string, unknown>;
  posts: Post[];
  opensAt: number;
  closesAt: number;
  teams: TeamInfo[];
}

/** Starts following a run (new or resumed): builds its toolkit and sets its timers. */
function track(o: TrackOptions) {
  const a = {
    run: o.run,
    guildId: o.guildId,
    type: o.type,
    content: o.content,
    posts: o.posts,
    opensAt: o.opensAt,
    closesAt: o.closesAt,
    lastRefreshAt: 0,
  } as Active;

  const { play, stopTimers: stopPlayTimers } = createPlay({
    runId: o.run.id,
    guildId: o.guildId,
    content: o.content,
    teams: o.teams,
    closesAt: o.closesAt,
    state: o.prep,
    refresh: () => refresh(a),
    save: () => save(a),
    end: () => void close(a),
    isOver: () => !stillActive(a) || !!a.closing,
    onError: (error) => log.error(`Event #${o.run.id} (${o.type.name}) failed in a timer`, { error }),
  });

  a.play = play;
  a.stopPlayTimers = stopPlayTimers;

  active.set(o.run.id, a);
  byGuild.set(o.guildId, o.run.id);
  schedule(a);

  return a;
}

/** False once a run was cancelled or finished, so late timers and retries leave it alone. */
const stillActive = (a: Active) => active.get(a.run.id) === a;

function stopTimers(a: Active) {
  clearTimeout(a.timer);
  clearTimeout(a.refreshTimer);
  clearTimeout(a.saveTimer);
  a.stopPlayTimers();
}

function forget(a: Active) {
  stopTimers(a);
  active.delete(a.run.id);
  if (byGuild.get(a.guildId) === a.run.id) byGuild.delete(a.guildId);
}

/** A 4xx from the website means the run cannot go on (cancelled, deleted), so retrying is pointless. */
const isPermanent = (error: unknown) => error instanceof ApiError && error.status >= 400 && error.status < 500;

/** Runs one of the event's hooks. A failing hook is logged, and the event carries on. */
async function runHook(a: Active, name: 'onOpen' | 'onClose') {
  try {
    await a.type[name]?.(a.play);
  } catch (error) {
    log.error(`Event #${a.run.id} (${a.type.name}) failed in ${name}`, { error });
  }
}

// ───────────── Running ─────────────

function schedule(a: Active) {
  clearTimeout(a.timer);
  const now = Date.now();

  if (a.run.status === 'announced') {
    a.timer = setTimeout(() => void open(a), Math.max(0, a.opensAt - now));
  } else if (a.run.status === 'open') {
    a.timer = setTimeout(() => void close(a), Math.max(0, a.closesAt - now));
  } else if (a.run.status === 'closed') {
    a.timer = setTimeout(() => void close(a), 0);
  }
}

async function open(a: Active) {
  if (!stillActive(a)) return;

  try {
    a.run = await teamsApi.updateRun(a.run.id, { status: 'open' });
    await editAll(a, (post) => openView(a, post));
    if (!stillActive(a)) return;

    schedule(a);
    await runHook(a, 'onOpen');
  } catch (error) {
    if (isPermanent(error)) {
      log.warn(`Event #${a.run.id} can no longer open; dropping it`, { error });
      forget(a);
      return;
    }

    log.error(`Could not open event #${a.run.id}, retrying`, { error });
    a.timer = setTimeout(() => void open(a), RETRY_MS);
  }
}

async function close(a: Active) {
  if (a.closing || !stillActive(a)) return;

  a.closing = true;
  stopTimers(a);

  try {
    // The last chance for an interactive event to record points, while answers are still open.
    if (a.run.status === 'open') await runHook(a, 'onClose');

    if (a.run.status !== 'closed') a.run = await teamsApi.updateRun(a.run.id, { status: 'closed' });

    const { results, teams } = await teamsApi.finish(a.run.id, a.content.reward, a.type.mode);
    forget(a);
    await editAll(a, (post) => resultsView(a, results, teams, post));

    log.action(`Event #${a.run.id} finished: ${results.answered} took part`);
  } catch (error) {
    a.closing = false;

    if (isPermanent(error)) {
      log.warn(`Event #${a.run.id} can no longer finish; dropping it`, { error });
      forget(a);
      return;
    }

    // Usually the website is unreachable. Answers are saved there, so finishing later loses nothing.
    log.error(`Could not finish event #${a.run.id}, retrying`, { error });
    a.timer = setTimeout(() => void close(a), RETRY_MS);
  }
}

/** Ends a run without scoring it. */
export async function cancelEvent(guildId: string) {
  const long = longRunning.get(guildId);

  if (long) {
    // The slot is freed even if cancelling fails part-way, so the server is never stuck "busy".
    try {
      await long.cancel();
    } finally {
      releaseLongEvent(guildId, long);
    }
    return true;
  }

  const a = runningIn(guildId);
  if (!a) return false;

  forget(a);
  await teamsApi.updateRun(a.run.id, { status: 'cancelled' });
  await editAll(a, () => build('info', { title: a.type.label, body: __('This event was cancelled.') }));
  return true;
}

// ───────────── Redrawing and saving ─────────────

/** play.refresh(): redraws the open message, at most once every REFRESH_GAP_MS. */
function refresh(a: Active) {
  if (a.refreshTimer || a.closing || a.run.status !== 'open') return;

  const wait = Math.max(0, a.lastRefreshAt + REFRESH_GAP_MS - Date.now());

  a.refreshTimer = setTimeout(() => {
    a.refreshTimer = undefined;
    a.lastRefreshAt = Date.now();

    if (stillActive(a) && !a.closing) void editAll(a, (post) => openView(a, post));
  }, wait);
}

/** play.save(): saves the event's state a few seconds later, batching changes made in between. */
function save(a: Active) {
  if (a.saveTimer) return;

  a.saveTimer = setTimeout(() => {
    a.saveTimer = undefined;
    if (!stillActive(a)) return;

    const state = { ...a.run.state, prep: a.play.state, posts: a.posts };
    teamsApi.updateRun(a.run.id, { state })
      .catch((error) => log.warn(`Could not save event #${a.run.id}`, { error }));
  }, SAVE_DELAY_MS);
}

// ───────────── Resuming ─────────────

interface SavedState {
  content?: Content;
  prep?: Record<string, unknown>;
  posts?: Post[];
  // Runs started before team channels saved a single channel and message.
  channelId?: string;
  messageId?: string;
}

async function resume() {
  const runs = await teamsApi.activeRuns();
  const teamsByGuild = new Map<string, TeamInfo[]>();

  for (const { run, guildId } of runs) {
    if (active.has(run.id) || !client().guilds.cache.has(guildId)) continue;

    // Long events resume themselves.
    const long = longTypes.get(run.type);
    if (long) {
      await resumeLong(long, run, guildId);
      continue;
    }

    const state = run.state as SavedState;
    const posts = savedPosts(state);
    const type = eventType(run.type);

    if (!type || !state.content || !posts.length || !isEnabledFor(guildId, 'teams')) {
      const why = type ? 'it cannot be resumed' : `type ${run.type} is no longer loaded`;
      log.warn(`Cancelling event #${run.id}: ${why}`);
      await teamsApi.updateRun(run.id, { status: 'cancelled' });
      continue;
    }

    if (!teamsByGuild.has(guildId)) {
      const { teams } = await teamsApi.competition(guildId);
      teamsByGuild.set(guildId, teamInfo(teams));
    }

    const a = track({
      run,
      guildId,
      type,
      content: state.content,
      prep: state.prep ?? {},
      posts,
      opensAt: run.opensAt ? Date.parse(run.opensAt) : Date.now(),
      closesAt: run.closesAt ? Date.parse(run.closesAt) : Date.now(),
      teams: teamsByGuild.get(guildId)!,
    });

    // An open interactive event restarts its own timers.
    if (run.status === 'open') await runHook(a, 'onOpen');

    log.info(`Resumed event #${run.id} (${run.status})`);
  }
}

/** The run's messages, including the single message older runs saved. */
function savedPosts(state: SavedState): Post[] {
  if (state.posts) return state.posts;

  if (state.channelId && state.messageId) {
    return [{ channelId: state.channelId, messageId: state.messageId, teamId: null }];
  }

  return [];
}

async function resumeLong(long: LongEventType, run: Run, guildId: string) {
  const resumed = await long.resume(run, guildId).catch((error) => {
    log.error(`Could not resume ${run.type} #${run.id}`, { error });
    return false;
  });

  if (!resumed) {
    log.warn(`Cancelling ${run.type} #${run.id}: it cannot be resumed`);
    await teamsApi.updateRun(run.id, { status: 'cancelled' });
  }
}

// ───────────── Messages ─────────────

async function fetchMessage(post: Post): Promise<Message | null> {
  const channel = await sendableChannel(client(), post.channelId);
  if (!channel || !('messages' in channel)) return null;

  return channel.messages.fetch(post.messageId).catch(() => null);
}

/** Edits every copy of the event message. One channel failing does not stop the others. */
async function editAll(a: Active, view: (post: Post) => Container) {
  await Promise.all(a.posts.map(async (post) => {
    try {
      const message = await fetchMessage(post);
      await message?.edit({ components: [view(post)], flags: MessageFlags.IsComponentsV2 });
    } catch (error) {
      log.warn(`Could not update event #${a.run.id} in <#${post.channelId}>`, { error });
    }
  }));
}

// ───────────── Answers ─────────────

/**
 * Records an answer to a question event and replies privately. The reply never says whether it
 * was right: players find out how their team did from the results.
 */
export async function submitAnswer(interaction: ButtonInteraction | ModalSubmitInteraction, a: Active, answer: string) {
  const correct = a.type.check?.(a.content, a.play.state, answer) ?? false;
  const player = userRef(interaction.user, interaction.member as never);
  const result = await teamsApi.answer(a.run.id, player, answer, correct);

  // Through the shared helper, which copes with the reply having been deferred while the website was slow.
  const reply = (body: string) => replyWith(interaction, 'info', { body });

  if (!result.accepted) {
    if (result.reason === 'no-team') return reply(__('Join a team first to take part.'));
    if (result.reason === 'already-answered') return reply(__('You have already answered this one.'));
    return reply(__('This event has closed.'));
  }

  // In a race the first correct answer ends the event, so there is nothing left to keep secret.
  if (a.type.mode === 'first' && correct) {
    await reply(__('You got it first!'));
    void close(a);
    return;
  }

  return reply(__('Answer received. Results are posted when the event closes.'));
}

// ───────────── Views ─────────────

/** colour: the team's, in a team channel. Leaving it out uses the standard event colour. */
function announceView(type: EventType, opensAt: number, colour?: number | null) {
  const startsIn = `<t:${unix(opensAt)}:R>`;

  return build('board', {
    title: type.label,
    body: `${type.description}\n${__('Starts %1. Get ready!', startsIn)}`,
    colour: colour ?? undefined,
  });
}

/** The open event: its prompt, then its answer buttons, or an interactive event's own view. */
function openView(a: Active, post: Post) {
  if (a.type.input.kind === 'custom') return interactiveView(a, post, false);

  const closesIn = `<t:${unix(a.closesAt)}:R>`;
  const footer = __('Closes %1 · %2 points', closesIn, String(a.content.reward));
  const body = `${a.type.prompt(a.content, a.play.state)}\n-# ${footer}`;

  const c = build('board', { title: a.type.label, body, colour: post.colour ?? undefined });
  addImage(c, a);
  addCredit(c, a);

  for (const row of answerRows(a)) c.addActionRowComponents(row);

  return c;
}

/**
 * An interactive event's message: prompt, the event's view, its buttons and the text below them.
 * The event shows its own countdown. Closed: the final view with every button disabled, used
 * as the top of the results message.
 */
function interactiveView(a: Active, post: Post, closed: boolean) {
  const view = a.type.view?.(a.play, post.teamId, closed);
  const body = [a.type.prompt(a.content, a.play.state), view?.text]
    .filter(Boolean)
    .join('\n');

  const c = build('board', { title: a.type.label, body, colour: post.colour ?? undefined });
  addImage(c, a);

  for (const row of playRows(a.run.id, view?.rows, closed)) c.addActionRowComponents(row);

  if (view?.after) c.addTextDisplayComponents((t) => t.setContent(view.after!));

  return c;
}

/** The content's picture, if it has one: a web link or an uploaded file. */
function addImage(c: Container, a: Active) {
  const image = a.type.image?.(a.content, a.play.state);
  if (!image) return;

  const url = /^https?:\/\//i.test(image) ? image : siteUrl(`/uploads/${image}`);
  c.addMediaGalleryComponents((gallery) => gallery.addItems((item) => item.setURL(url)));
}

/** The answer buttons of a question event, five to a row. */
function answerRows(a: Active) {
  const buttons = answerButtons(a);
  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(buttons.slice(i, i + 5)));
  }

  return rows;
}

function answerButtons(a: Active): ButtonBuilder[] {
  const input = a.type.input;

  if (input.kind === 'modal') {
    const openBox = new ButtonBuilder()
      .setCustomId(`teams:answer:${a.run.id}`)
      .setLabel(input.button)
      .setStyle(ButtonStyle.Primary);

    return [openBox];
  }

  if (input.kind !== 'buttons') return [];

  return input.choices(a.content, a.play.state).slice(0, 20).map((choice, i) => new ButtonBuilder()
    .setCustomId(`teams:answer:${a.run.id}:${i}`)
    .setLabel(choice.label.slice(0, 80))
    .setStyle(ButtonStyle[choice.style ?? 'Secondary']));
}

/**
 * Results for one channel: how many took part, this team's points, and the event's own summary.
 * In question events the answer and other teams' points stay hidden.
 */
function resultsView(a: Active, results: RunResults, teams: Team[], post: Post) {
  const lines: string[] = [];

  if (a.type.mode === 'points') {
    lines.push(__('%1 took part', String(results.answered)));
  } else {
    const percent = results.answered ? Math.round((results.correct / results.answered) * 100) : 0;
    lines.push(__('%1 answered · %2% correct', String(results.answered), String(percent)));
  }

  const team = teams.find((t) => t.id === post.teamId);
  if (team) {
    const earned = results.byTeam[team.id] ?? 0;
    lines.push(__('%1 earned **%2** points.', team.name, String(earned)));
  }

  const winner = winnerLine(a, results, teams);
  if (winner) lines.push(winner);

  const summary = a.type.summary?.(a.play, results, post.teamId);
  if (summary) lines.push(summary);

  // An interactive event keeps its final board or history on show, with the results below.
  if (a.type.input.kind === 'custom') {
    const c = interactiveView(a, post, true);
    c.addSeparatorComponents((s) => s);
    c.addTextDisplayComponents((t) => t.setContent(`### ${__('Results')}\n${lines.join('\n')}`));
    addCredit(c, a);
    return c;
  }

  const c = build('board', {
    title: `${a.type.label}: ${__('results')}`,
    body: lines.join('\n'),
    colour: team?.colour ?? post.colour ?? undefined,
  });

  addCredit(c, a);
  return c;
}

/** "Won by X for Red!" in a race, or the top scorer in a points event. */
function winnerLine(a: Active, results: RunResults, teams: Team[]) {
  const top = results.winners[0];
  if (!top) return undefined;

  const who = top.discordId ? `<@${top.discordId}>` : top.displayName;
  const team = teams.find((t) => t.id === top.teamId)?.name ?? '?';

  if (a.type.mode === 'first') return __('Won by %1 for %2!', who, team);

  if (a.type.mode === 'points' && top.amount > 0) {
    return __('Top scorer: %1 (%2) with %3 points.', who, team, String(top.amount));
  }

  return undefined;
}

/** Small text naming whoever wrote the question or word. */
function addCredit(c: Container, a: Active) {
  if (!a.content.credit) return;

  c.addTextDisplayComponents((t) => t.setContent(`-# ${__('Submitted by %1', a.content.credit!)}`));
}
