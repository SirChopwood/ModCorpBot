import { MessageFlags, type ButtonInteraction, type AnySelectMenuInteraction, type Client } from 'discord.js';
import { ApiError, build, config, isEnabledFor, reply, replyRaw, runSafe, userRef, __, type ModuleContext } from '../../../src/sdk.ts';
import { createLogger } from '../../../src/core/logger.ts';
import { teamsApi, type Run, type Team } from '../../teams/lib/client.ts';
import {
  cancelEvent,
  claimLongEvent,
  registerLongEventType,
  releaseLongEvent,
  unregisterLongEventType,
  type LongEventHandle,
} from '../../teams/lib/runner.ts';
import { sendableChannel } from '../../teams/lib/views.ts';
import { raidsApi, type Raid, type RoundResults } from './client.ts';
import { OVERLAY_LINGER_MS, type RaidOverlay } from './types.ts';
import * as views from './views.ts';

/**
 * Runs a raid: class selection, then each encounter's rounds (choose, resolve, results), then the ending.
 *
 * Every step saves the raid's progress on the website before waiting for the next one, so after a
 * restart the raid carries on from the step it was on, even mid-encounter. Waiting uses a saved
 * deadline rather than a chain of timeouts, so resuming just means scheduling that deadline again.
 */

export const RAID_EVENT_TYPE = 'raid';

/** 'finishing': the last round is done and only scoring the raid on the website is left. */
type Phase = 'classes' | 'choosing' | 'round-gap' | 'encounter-gap' | 'finishing';

/** Where the raid posts: each team's own channel, plus a shared channel for teams without one. */
interface Post {
  channelId: string;
  teamId: number | null;
}

interface MessageRef {
  channelId: string;
  messageId: string;
  /** Missing on messages saved before team colours were added. */
  teamId?: number | null;
}

interface RaidState {
  phase: Phase;
  encounter: number;
  round: number;
  deadline: number;
  posts: Post[];
  /** The current round's menu messages, so they can be closed when the round resolves. */
  roundMessages: MessageRef[];
  teams: views.TeamInfo[];
  /** Passes and actions per team in the current encounter, for the overlay's bar. */
  progress: Record<string, { passes: number; actions: number }>;
}

interface Running {
  raid: Raid;
  guildId: string;
  state: RaidState;
  handle: LongEventHandle;
  timer?: NodeJS.Timeout;
  busy?: boolean;
  /** Set once the current round starts closing, so no new choices slip in while it resolves. */
  closing?: boolean;
  /** A save that failed after its step was done: the retry only saves, rather than repeating the step. */
  unsaved?: { overlay?: RaidOverlay };
}

const RETRY_MS = 15_000;

const log = createLogger('raids');
const running = new Map<number, Running>();

/** Each player's latest choice interaction per round, so their private result can follow up on it. */
const choiceInteractions = new Map<string, Map<string, AnySelectMenuInteraction>>();

let ctx: ModuleContext | null = null;

const client = (): Client => ctx!.client;
const roundKey = (raidId: number, encounter: number, round: number) => `${raidId}:${encounter}:${round}`;

// ───────────── Lifecycle ─────────────

/** Called by the module's setup: lets the teams runner resume raids after a restart. */
export function startRaids(moduleCtx: ModuleContext) {
  ctx = moduleCtx;
  registerLongEventType({ name: RAID_EVENT_TYPE, resume: resumeRaid });
}

/** Called by the module's teardown: stops every timer and frees the servers' event slots. */
export function stopRaids() {
  for (const r of running.values()) {
    clearTimeout(r.timer);
    releaseLongEvent(r.guildId, r.handle);
  }

  running.clear();
  choiceInteractions.clear();
  unregisterLongEventType(RAID_EVENT_TYPE);
  ctx = null;
}

/** The raid running in a server, if any. */
export function raidIn(guildId: string) {
  return [...running.values()].find((r) => r.guildId === guildId);
}

// ───────────── Starting ─────────────

export type StartResult = { ok: true; name: string } | { ok: false; reason: string };

/** A refusal meant for the person who started the raid, rather than a fault. */
class UserError extends Error {}

/** Starts a raid: takes the server's event slot, creates the run on the website and posts the intro. */
export async function startRaid(guildId: string, contentId: number, opts: { channelId?: string; by?: string } = {}): Promise<StartResult> {
  if (!ctx) return { ok: false, reason: __('The raids module is not running.') };

  // Take the server's event slot first. A cancel before the raid is running is remembered and acted on below.
  let raidId = 0;
  let runId = 0;
  let cancelledEarly = false;
  let r: Running | undefined;

  const handle: LongEventHandle = {
    label: 'Raid',
    cancel: async () => {
      if (running.has(raidId)) return cancelRaid(raidId);
      cancelledEarly = true;
    },
  };

  if (!claimLongEvent(guildId, handle)) return { ok: false, reason: __('An event is already running.') };

  try {
    const { competition, teams } = await teamsApi.competition(guildId);
    if (!competition) throw new UserError(__('There is no active competition.'));
    if (!teams.length) throw new UserError(__('The competition has no teams yet.'));

    const posts = await raidPosts(guildId, teams, opts.channelId);
    if (!posts.length) {
      throw new UserError(__('Give each team a channel (with /team edit or on the website), or set an event channel in the Teams settings.'));
    }

    const run = await teamsApi.createRun(competition.id, { type: RAID_EVENT_TYPE, state: {} });
    runId = run.id;

    const raid = await raidsApi.start(contentId, run.id, opts.by);
    raidId = raid.id;

    await teamsApi.updateRun(run.id, { status: 'open', state: { raidId: raid.id } });
    if (cancelledEarly) throw new UserError(__('This raid was cancelled.'));

    r = { raid, guildId, state: initialState(raid, teams, posts), handle };
    running.set(raid.id, r);

    await announceStart(r);

    log.action(`Raid #${raid.id} (${raid.snapshot.name}) started in ${guildId}`);
    return { ok: true, name: raid.snapshot.name };
  } catch (error) {
    // Cancelled while starting (with /event cancel or from the website): the cancel has done the tidying.
    const cancelledMeanwhile = cancelledEarly || (r !== undefined && !stillRunning(r));

    if (r) forget(r);
    releaseLongEvent(guildId, handle);
    await abandonStart(raidId, runId);

    if (cancelledMeanwhile) return { ok: false, reason: __('This raid was cancelled.') };
    if (error instanceof UserError) return { ok: false, reason: error.message };
    throw error;
  }
}

/** A new raid's state: choosing classes until the first encounter. */
function initialState(raid: Raid, teams: Team[], posts: Post[]): RaidState {
  return {
    phase: 'classes',
    encounter: 0,
    round: 0,
    deadline: Date.now() + raid.snapshot.timings.classSeconds * 1000,
    posts,
    roundMessages: [],
    teams: teams.map((t) => ({ id: t.id, name: t.name, colour: t.colour })),
    progress: {},
  };
}

/** Posts the intro, shows "Raid Starting" on the overlay for a few seconds, then waits for class picking. */
async function announceStart(r: Running) {
  const { raid, state } = r;

  await postToAll(r, (post) => views.introView(raid.id, raid.snapshot, state.deadline, teamColour(r, post.teamId)));

  const message = {
    announcement: __('Raid Starting'),
    announcementUntil: Date.now() + OVERLAY_LINGER_MS,
    title: raid.snapshot.name,
    subtitle: __('Choose your class'),
  };

  await saveThenWait(r, overlayFor(r, message, state.deadline));
}

/** Cancels a raid (or just its run) that got created but could not start properly, so it does not linger. */
async function abandonStart(raidId: number, runId: number) {
  // Cancelling the raid also cancels its run on the website.
  if (raidId) {
    await raidsApi.save(raidId, { cancel: true, overlay: null }).catch(() => undefined);
  } else if (runId) {
    await teamsApi.updateRun(runId, { status: 'cancelled' }).catch(() => undefined);
  }
}

/** Where the raid posts: the given channel only, or each team's channel plus the event channel for teams without one. */
async function raidPosts(guildId: string, teams: Team[], only?: string) {
  const targets: Post[] = [];

  if (only) {
    targets.push({ channelId: only, teamId: null });
  } else {
    for (const team of teams) {
      if (team.channelId) targets.push({ channelId: team.channelId, teamId: team.id });
    }

    const eventChannel = config.moduleSettings<{ eventChannel?: string }>(guildId, 'teams').eventChannel;
    const someTeamHasNoChannel = teams.some((t) => !t.channelId);
    if (someTeamHasNoChannel && eventChannel) targets.push({ channelId: eventChannel, teamId: null });
  }

  const usable: Post[] = [];
  for (const t of targets) {
    if (await sendableChannel(client(), t.channelId)) usable.push(t);
  }
  return usable;
}

// ───────────── Steps ─────────────

/** False once a raid was cancelled, finished or stopped, so late timers and replies leave it alone. */
const stillRunning = (r: Running) => running.get(r.raid.id) === r;

/** A 400 means the website no longer runs the raid (cancelled elsewhere); a 404, that it is gone. */
const isGone = (error: unknown) => error instanceof ApiError && (error.status === 400 || error.status === 404);

/** Runs the next step later, in the server's context so its messages use the server's language. */
function runStepIn(r: Running, wait: number) {
  clearTimeout(r.timer);
  r.timer = setTimeout(() => void runSafe('raids', 'Raid step', () => step(r), r.guildId), wait);
}

/** Waits for the saved deadline, then runs the next step. */
function schedule(r: Running) {
  if (!stillRunning(r)) return;

  const wait = Math.max(0, r.state.deadline - Date.now());
  runStepIn(r, wait);
}

/** Runs whatever comes after the current phase. On failure it tries the same step again shortly. */
async function step(r: Running) {
  if (r.busy || !stillRunning(r)) return;
  r.busy = true;

  try {
    const { phase, encounter, round } = r.state;

    if (r.unsaved) await saveThenWait(r, r.unsaved.overlay);
    else if (phase === 'classes') await beginEncounter(r, 0);
    else if (phase === 'choosing') await resolveRound(r);
    else if (phase === 'round-gap') await openRound(r, encounter, round + 1);
    else if (phase === 'encounter-gap') await beginEncounter(r, encounter + 1);
    else if (phase === 'finishing') await finishRaid(r);
  } catch (error) {
    if (isGone(error)) {
      log.warn(`Raid #${r.raid.id} is no longer running on the website; stopping`);
      forget(r);
      return;
    }

    log.error(`Raid #${r.raid.id} step failed, retrying`, { error });
    if (stillRunning(r)) runStepIn(r, RETRY_MS);
  } finally {
    r.busy = false;
  }
}

/** Posts an encounter's intro, then opens its first round. */
async function beginEncounter(r: Running, encounter: number) {
  const { encounters } = r.raid.snapshot.data;
  const e = encounters[encounter]!;

  await postToAll(r, (post) => views.encounterView(e.title, e.intro, encounter + 1, encounters.length, teamColour(r, post.teamId)));
  await openRound(r, encounter, 0);
}

/** Posts a round's choice menus and waits for choices to close. */
async function openRound(r: Running, encounter: number, round: number) {
  const { snapshot, id } = r.raid;
  const e = snapshot.data.encounters[encounter]!;
  const rd = e.rounds[round]!;
  const closes = Date.now() + snapshot.timings.choiceSeconds * 1000;

  const messages = await postToAll(r, (post) => {
    const colour = teamColour(r, post.teamId);
    return views.roundView(id, encounter, round, rd.name, rd.opening, rd.options, closes, colour);
  });

  // A new encounter starts its overlay bar afresh.
  const progress = round === 0 ? {} : r.state.progress;

  Object.assign(r.state, { phase: 'choosing', encounter, round, deadline: closes, roundMessages: messages, progress });
  r.closing = false;

  await saveThenWait(r, overlayFor(r, { title: e.title, subtitle: rd.name }, closes));
}

/** Closes the round's menus, rolls everyone's checks on the website and posts the results. */
async function resolveRound(r: Running) {
  const { snapshot, id } = r.raid;
  const { encounter, round } = r.state;
  const rd = snapshot.data.encounters[encounter]!.rounds[round]!;

  r.closing = true;
  await editAll(r.state.roundMessages, (ref) => views.roundClosedView(rd.name, rd.opening, teamColour(r, ref.teamId)));

  // Roll before posting anything, so a failed roll that is retried does not post twice.
  const results = await raidsApi.resolve(id, encounter, round);
  if (!stillRunning(r)) return;

  if (rd.preResult) await postToAll(r, (post) => views.textView(rd.preResult, teamColour(r, post.teamId)));
  await sendPrivateResults(r, results);

  await postToAll(r, (post) => {
    const colour = teamColour(r, post.teamId);
    return views.roundResultsView(id, encounter, round, rd.postResult, results, r.state.teams, colour);
  });

  addProgress(r, results);
  await moveOn(r);
}

/** After a round's results: a gap before the next round or encounter, or the end of the raid. */
async function moveOn(r: Running) {
  const { snapshot } = r.raid;
  const { encounter, round } = r.state;
  const e = snapshot.data.encounters[encounter]!;

  const moreRounds = round + 1 < e.rounds.length;
  const moreEncounters = encounter + 1 < snapshot.data.encounters.length;

  if (moreRounds) {
    const message = { title: e.title, subtitle: __('Next round soon') };
    return waitInPhase(r, 'round-gap', snapshot.timings.roundGapSeconds, message);
  }

  if (e.ending) await postToAll(r, (post) => views.textView(e.ending, teamColour(r, post.teamId)));

  if (moreEncounters) {
    const message = { title: e.title, subtitle: __('Encounter complete') };
    return waitInPhase(r, 'encounter-gap', snapshot.timings.encounterGapSeconds, message);
  }

  // Saved as its own step, so a failed or interrupted finish is retried without replaying the round.
  r.state.phase = 'finishing';
  r.state.deadline = Date.now();
  await saveThenWait(r);
}

/** Moves to a gap phase, shows it on the overlay and waits for it to end. */
async function waitInPhase(r: Running, phase: Phase, seconds: number, message: OverlayMessage) {
  r.state.phase = phase;
  r.state.deadline = Date.now() + seconds * 1000;

  await saveThenWait(r, overlayFor(r, message, r.state.deadline));
}

/** Scores the raid on the website and posts each channel's ending. */
async function finishRaid(r: Running) {
  const { snapshot, id } = r.raid;

  // The website shows "Raid Ending" on the overlay itself, which then hides.
  const { results } = await raidsApi.finish(id);

  await postToAll(r, (post) => {
    const team = r.state.teams.find((t) => t.id === post.teamId);
    const earned = team ? results.byTeam[team.id] ?? 0 : null;

    return views.endView(snapshot.data.ending, earned, team?.name ?? null, results.totalPasses, team?.colour);
  });

  forget(r);
  log.action(`Raid #${id} finished: ${results.totalPasses} passes, ${results.players} players`);
}

/** Ends a raid without scoring it. */
export async function cancelRaid(raidId: number) {
  const r = running.get(raidId);
  if (!r) return;

  forget(r);
  await raidsApi.save(raidId, { cancel: true, overlay: null });
  await editAll(r.state.roundMessages, () => views.cancelledView(r.raid.snapshot.name));
  await postToAll(r, () => views.cancelledView(r.raid.snapshot.name));

  log.action(`Raid #${raidId} cancelled`);
}

/**
 * Cancels a raid from the website. A raid this bot is running is cancelled through the teams
 * runner, so its event slot is freed; one it isn't running (left over from a crash) is just closed.
 */
export async function cancelFromWebsite(guildId: string, raidId: number) {
  const r = running.get(raidId);

  // The action only names a raid id, so make sure it belongs to the server that asked.
  if (r && r.guildId !== guildId) throw new Error(__('That raid belongs to another server'));

  if (r) {
    await cancelEvent(r.guildId);
    return __('Cancelled %1', r.raid.snapshot.name);
  }

  const raid = await raidsApi.get(raidId);
  if (raid.guildId !== guildId) throw new Error(__('That raid belongs to another server'));
  if (raid.status !== 'running') return __('That raid had already ended');

  await raidsApi.save(raidId, { cancel: true, overlay: null });
  return __('Closed %1', raid.snapshot.name);
}

/** Stops tracking a raid: its timer, its place in the running list, its event slot and its stored choices. */
function forget(r: Running) {
  clearTimeout(r.timer);
  if (stillRunning(r)) running.delete(r.raid.id);
  releaseLongEvent(r.guildId, r.handle);

  for (const key of choiceInteractions.keys()) {
    if (key.startsWith(`${r.raid.id}:`)) choiceInteractions.delete(key);
  }
}

// ───────────── Resuming ─────────────

/** Picks a raid back up after a restart, from the progress it saved. */
async function resumeRaid(run: Run, guildId: string) {
  const raidId = Number(run.state.raidId);
  if (!raidId || !ctx) return false;

  const raid = await raidsApi.get(raidId);
  const state = raid.state as unknown as RaidState;

  const isRunning = raid.status === 'running';
  const canContinue = isRunning && Boolean(state.phase) && isEnabledFor(guildId, 'raids');

  const handle: LongEventHandle = { label: 'Raid', cancel: () => cancelRaid(raidId) };
  const claimed = canContinue && claimLongEvent(guildId, handle);

  // A raid that cannot carry on is closed on the website too, so it does not stay "running" there.
  if (!claimed) {
    if (isRunning) await raidsApi.save(raidId, { cancel: true, overlay: null });
    return false;
  }

  const r: Running = { raid, guildId, state, handle };
  running.set(raidId, r);
  schedule(r);

  log.info(`Resumed raid #${raidId} (${state.phase}, encounter ${state.encounter + 1}, round ${state.round + 1})`);
  return true;
}

// ───────────── Players ─────────────

/** "Pick class" on the raid intro: opens the private class picker. */
export async function openClassPicker(interaction: ButtonInteraction, raidId: number) {
  const r = running.get(raidId);
  if (!r) return reply(interaction, 'info', { body: __('This raid has ended.') });

  return interaction.reply({
    components: views.classPickerPrivate(raidId, r.raid.snapshot.classes),
    flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
  });
}

/** Choosing a class in the private picker previews it, in the same message. */
export async function previewClass(interaction: AnySelectMenuInteraction, raidId: number) {
  const r = running.get(raidId);
  if (!r) return reply(interaction, 'info', { body: __('This raid has ended.') });

  const selectedId = Number(interaction.values[0]);

  return interaction.update({
    components: views.classPickerPrivate(raidId, r.raid.snapshot.classes, selectedId),
    flags: MessageFlags.IsComponentsV2,
  });
}

/** The confirm button on a previewed class. */
export async function confirmClass(interaction: ButtonInteraction, raidId: number, classId: number) {
  const r = running.get(raidId);
  if (!r) return reply(interaction, 'info', { body: __('This raid has ended.') });

  const cls = r.raid.snapshot.classes.find((c) => c.id === classId);
  if (!cls) return reply(interaction, 'error', { body: __('That class is not available.') });

  // The website call can be slow, so acknowledge the click first, keeping the picker in place.
  await interaction.deferUpdate();

  const player = userRef(interaction.user, interaction.member as never);
  const result = await raidsApi.pickClass(raidId, player, classId);

  // A refusal comes as a separate private message, so the picker stays usable.
  if (!result.accepted) {
    const body = result.reason === 'no-team' ? __('Join a team first to take part.') : __('This raid has ended.');
    const flags = MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral;

    return interaction.followUp({ components: [build('info', { body })], flags });
  }

  return interaction.editReply({
    components: views.classPickerPrivate(raidId, r.raid.snapshot.classes, classId, classId),
    flags: MessageFlags.IsComponentsV2,
  });
}

/** A pick from a round's action menu: records it and confirms privately. Players can change it until the round closes. */
export async function chooseOption(interaction: AnySelectMenuInteraction, raidId: number, encounter: number, round: number) {
  const r = running.get(raidId);

  // Once the round starts closing, a late choice could miss the roll, so it is refused.
  const isOpen = r?.state.phase === 'choosing' && !r.closing;
  const isCurrent = isOpen && r.state.encounter === encounter && r.state.round === round;
  if (!r || !isCurrent) return reply(interaction, 'info', { body: __('This round has closed.') });

  const optionIndex = Number(interaction.values[0]);
  const option = r.raid.snapshot.data.encounters[encounter]?.rounds[round]?.options[optionIndex];
  if (!option) return reply(interaction, 'error', { body: __('That action is not available.') });

  const player = userRef(interaction.user, interaction.member as never);
  const result = await raidsApi.choose(raidId, player, encounter, round, optionIndex);

  if (!result.accepted) {
    if (result.reason === 'no-class') {
      return reply(interaction, 'info', { body: __('Choose a class from the raid\'s first message before you act.') });
    }
    return reply(interaction, 'info', { body: __('This round has closed.') });
  }

  // Keep the interaction, so the result can follow up privately when the round resolves.
  const key = roundKey(raidId, encounter, round);
  const forRound = choiceInteractions.get(key) ?? new Map<string, AnySelectMenuInteraction>();
  forRound.set(interaction.user.id, interaction);
  choiceInteractions.set(key, forRound);

  return replyRaw(interaction, views.choiceMadePrivate(option));
}

/** The "My result" button: works any time, even after a restart lost the follow-ups. */
export async function showResult(interaction: ButtonInteraction | AnySelectMenuInteraction, raidId: number, encounter: number, round: number) {
  const results = await raidsApi.results(raidId, encounter, round);
  const mine = results.players.find((p) => p.discordId === interaction.user.id);
  if (!mine || mine.passed === null) return reply(interaction, 'info', { body: __('You did not act in this round.') });

  const r = running.get(raidId);
  const snapshot = r?.raid.snapshot ?? (await raidsApi.get(raidId)).snapshot;
  const option = snapshot.data.encounters[encounter]?.rounds[round]?.options[mine.option];
  if (!option) return reply(interaction, 'info', { body: __('You did not act in this round.') });

  return replyRaw(interaction, views.resultPrivate(option, mine.roll, mine.total, mine.passed));
}

/** Sends each player their own result as a private follow-up to their choice. */
async function sendPrivateResults(r: Running, results: RoundResults) {
  const { encounter, round } = r.state;
  const key = roundKey(r.raid.id, encounter, round);

  const interactions = choiceInteractions.get(key);
  choiceInteractions.delete(key);
  if (!interactions) return;

  const rd = r.raid.snapshot.data.encounters[encounter]!.rounds[round]!;

  await Promise.all(results.players.map(async (p) => {
    const interaction = p.discordId ? interactions.get(p.discordId) : undefined;
    const option = rd.options[p.option];
    if (!interaction || !option || p.passed === null) return;

    // Interaction tokens last 15 minutes; past that, the "My result" button still works.
    await interaction.followUp({
      components: [views.resultPrivate(option, p.roll, p.total, p.passed)],
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    }).catch(() => undefined);
  }));
}

// ───────────── Overlay ─────────────

/** Adds a round's passes and actions to each team's total for this encounter. */
function addProgress(r: Running, results: RoundResults) {
  for (const [teamId, t] of Object.entries(results.teams)) {
    const p = r.state.progress[teamId] ??= { passes: 0, actions: 0 };
    p.passes += t.passes;
    p.actions += t.passes + t.fails;
  }
}

/** The overlay's text: an optional announcement (shown until announcementUntil), then a title and subtitle. */
type OverlayMessage = { announcement?: string; announcementUntil?: number; title: string; subtitle: string };

/**
 * The overlay's state. The bar shows each team's pass rate this encounter: as boss health falling
 * ('hp') or as a puzzle filling up ('puzzle').
 */
function overlayFor(r: Running, message: OverlayMessage, endsAt: number | null): RaidOverlay {
  const e = r.raid.snapshot.data.encounters[r.state.encounter];
  const showBoss = r.state.phase !== 'classes' && e && e.boss !== 'none';

  const teams = r.state.teams.map((t) => {
    const p = r.state.progress[t.id];
    const rate = p?.actions ? p.passes / p.actions : 0;
    const percent = Math.round((e?.boss === 'hp' ? 1 - rate : rate) * 100);

    return { teamId: t.id, name: t.name, colour: t.colour, percent };
  });

  const boss: RaidOverlay['boss'] = showBoss
    ? { mode: e.boss, label: e.bossLabel || e.title, teams }
    : { mode: 'none', label: '', teams: [] };

  const timer: RaidOverlay['timer'] = endsAt
    ? { mode: 'running', startsAt: Date.now(), endsAt }
    : { mode: 'none', startsAt: null, endsAt: null };

  return {
    boss,
    message: {
      announcement: message.announcement ?? '',
      announcementUntil: message.announcementUntil ?? null,
      title: message.title,
      subtitle: message.subtitle,
    },
    timer,
  };
}

/** Saves progress, and the overlay when given, on the website. Called after every step, before waiting. */
async function save(r: Running, overlay?: RaidOverlay) {
  const state = r.state as unknown as Record<string, unknown>;
  await raidsApi.save(r.raid.id, { state, overlay });
}

/**
 * Saves progress, then waits for the deadline. If the save fails, the retry only saves again,
 * so the step's messages are not posted twice.
 */
async function saveThenWait(r: Running, overlay?: RaidOverlay) {
  r.unsaved = { overlay };
  await save(r, overlay);

  r.unsaved = undefined;
  schedule(r);
}

// ───────────── Posting ─────────────

/** A team channel's messages wear the team's colour; the shared channel's keep the raid's. */
function teamColour(r: Running, teamId: number | null | undefined) {
  return r.state.teams.find((t) => t.id === teamId)?.colour;
}

/** Posts a message in every raid channel. A channel that fails is logged and skipped. */
async function postToAll(r: Running, view: (post: Post) => ReturnType<typeof build>) {
  const refs: MessageRef[] = [];

  await Promise.all(r.state.posts.map(async (post) => {
    try {
      const channel = await sendableChannel(client(), post.channelId);
      const message = await channel?.send({ components: [view(post)], flags: MessageFlags.IsComponentsV2 });

      if (message) refs.push({ channelId: post.channelId, messageId: message.id, teamId: post.teamId });
    } catch (error) {
      log.warn(`Raid #${r.raid.id} could not post in <#${post.channelId}>`, { error });
    }
  }));

  return refs;
}

/** Edits messages the raid posted, such as closing a round's menus. Missing messages are skipped. */
async function editAll(refs: MessageRef[], view: (ref: MessageRef) => ReturnType<typeof build>) {
  await Promise.all(refs.map(async (ref) => {
    try {
      const channel = await sendableChannel(client(), ref.channelId);
      if (!channel || !('messages' in channel)) return;

      const message = await channel.messages.fetch(ref.messageId);
      await message.edit({ components: [view(ref)], flags: MessageFlags.IsComponentsV2 });
    } catch {
      // A deleted message or channel just means there is nothing to close.
    }
  }));
}
