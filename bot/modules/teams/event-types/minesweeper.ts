import { __ } from '../../../src/sdk.ts';
import type { Play, PlayButton, PlayerRef, PlayInteraction, PlayView } from '../lib/play.ts';
import { defineEventType } from '../lib/registry.ts';
import { numberField, shuffled } from '../lib/text.ts';

/**
 * Minesweeper, as a team effort. Every team clears its own copy of the same 5×5 minefield,
 * shown in its team channel. Anyone on the team can dig, but each player has a cooldown between
 * digs, timed so that one player alone can't clear the board in time and two can.
 *
 * Digging a safe tile earns points, hitting a mine loses some (and doubles that player's
 * cooldown), and clearing the board pays a bonus split between everyone who helped.
 *
 * Teams without a channel share the event channel; there they open their board privately.
 */

// ───────────── Rules ─────────────

const SIZE = 5;
const TILES = SIZE * SIZE;
const DURATION_SECONDS = 90;

/**
 * Cooldowns leave two players this much spare time over what they need. 1.25 means two players
 * can make 25% more digs than the board needs, while one player can make well under half.
 */
const TWO_PLAYER_SLACK = 1.25;

/** Hitting a mine makes the player wait this many times longer. */
const MINE_COOLDOWN_FACTOR = 2;

interface Rules {
  mines: number;
  tilePoints: number;
  minePenalty: number;
  clearBonus: number;
}

function rules(data: Record<string, unknown>): Rules {
  return {
    mines: numberField(data, 'mines', 5, 1, 12),
    tilePoints: numberField(data, 'tilePoints', 2, 0, 100),
    minePenalty: numberField(data, 'minePenalty', 5, 0, 100),
    clearBonus: numberField(data, 'clearBonus', 20, 0, 1000),
  };
}

/** The wait between one player's digs, in ms. */
function cooldownMs(mines: number) {
  const safeTiles = TILES - mines;
  const digsEachForTwo = Math.ceil(safeTiles / 2);

  return Math.floor((DURATION_SECONDS * 1000) / (digsEachForTwo * TWO_PLAYER_SLACK));
}

// ───────────── State ─────────────

/** One dig, for the action log under the board. */
interface LogEntry {
  name: string;
  tile: number;
  mine: boolean;
  /** How many mines touch the tile (safe tiles only). */
  count: number;
}

/** One team's board. Keys are tile numbers, 0 to 24, left to right and top to bottom. */
interface Board {
  revealed: Record<number, 'safe' | 'mine'>;
  minesHit: number;
  /** User IDs of everyone who dug on this board, for the clear bonus. */
  helpers: string[];
  clearedAt: number | null;
  log: LogEntry[];
}

interface State extends Record<string, unknown> {
  /** Where the mines are. Every team gets the same layout, so it's fair. */
  mines: number[];
  /** Team ID → that team's board. */
  boards: Record<string, Board>;
  /** User ID → points so far this event. */
  scores: Record<string, number>;
  /** User ID → player, to score them again later (the clear bonus). */
  players: Record<string, PlayerRef>;
  openedAt: number;
}

/** When each player can dig next: "runId:userId" → time in ms. Not saved: a restart resets it. */
const nextDigAt = new Map<string, number>();

function boardFor(state: State, teamId: number) {
  const key = String(teamId);

  state.boards[key] ??= { revealed: {}, minesHit: 0, helpers: [], clearedAt: null, log: [] };
  state.boards[key].log ??= [];
  return state.boards[key];
}

function safeFound(board: Board) {
  return Object.values(board.revealed).filter((tile) => tile === 'safe').length;
}

/** The tiles around one tile (up to eight). */
function neighbours(tile: number) {
  const row = Math.floor(tile / SIZE);
  const col = tile % SIZE;
  const around: number[] = [];

  for (let r = row - 1; r <= row + 1; r++) {
    for (let c = col - 1; c <= col + 1; c++) {
      const inside = r >= 0 && r < SIZE && c >= 0 && c < SIZE;
      const isSelf = r === row && c === col;

      if (inside && !isSelf) around.push(r * SIZE + c);
    }
  }

  return around;
}

/** How many mines touch a tile: the number a revealed tile shows. */
function minesAround(state: State, tile: number) {
  return neighbours(tile).filter((t) => state.mines.includes(t)).length;
}

// ───────────── Drawing ─────────────

/** How many log lines a board shows: the latest digs, to keep the message short. */
const LOG_LINES = 10;

/**
 * The board as rows of buttons. Hidden tiles are blank grey buttons; dug safe tiles turn blue and
 * show their number; a mine that was hit is a red X. Once the board is finished (`reveal`), every
 * tile is shown and disabled: safe tiles blue with their number, untouched mines red and blank.
 * `where` marks digs from a private board, so the reply redraws that board.
 */
function boardRows(state: State, board: Board, where: 'public' | 'private', reveal: boolean): PlayButton[][] {
  const rows: PlayButton[][] = [];

  for (let row = 0; row < SIZE; row++) {
    const buttons: PlayButton[] = [];

    for (let col = 0; col < SIZE; col++) {
      const tile = row * SIZE + col;
      const args = where === 'private' ? [tile, 'private'] : [tile];
      buttons.push(tileButton(state, board, tile, args, reveal));
    }

    rows.push(buttons);
  }

  return rows;
}

function tileButton(state: State, board: Board, tile: number, args: (string | number)[], reveal: boolean): PlayButton {
  const dug = board.revealed[tile];
  const isMine = state.mines.includes(tile);

  if (dug === 'mine') {
    return { label: 'X', action: 'dig', args, style: 'Danger', disabled: true };
  }

  if (dug === 'safe' || (reveal && !isMine)) {
    const count = minesAround(state, tile);
    return { label: count ? String(count) : '', action: 'dig', args, style: 'Primary', disabled: true };
  }

  if (reveal) {
    return { label: '', action: 'dig', args, style: 'Danger', disabled: true };
  }

  return { label: '', action: 'dig', args, style: 'Secondary' };
}

/** "[Col 3, Row 4]", counted from 1. */
function tileName(tile: number) {
  return __('[Col %1, Row %2]', String((tile % SIZE) + 1), String(Math.floor(tile / SIZE) + 1));
}

/** "- Ramiris cleared [Col 3, Row 4] - 2 Adjacent Mines" */
function logLine(entry: LogEntry) {
  let outcome: string;

  if (entry.mine) outcome = __('They exploded!');
  else if (entry.count === 0) outcome = __('No adjacent mines');
  else if (entry.count === 1) outcome = __('1 Adjacent Mine');
  else outcome = __('%1 Adjacent Mines', String(entry.count));

  return `- ${__('%1 cleared %2 - %3', entry.name, tileName(entry.tile), outcome)}`;
}

/** "Red: 12 of 20 safe tiles found · 1 mine hit", or the clear time. */
function statusLine(play: Play<State>, teamId: number) {
  const board = boardFor(play.state, teamId);
  const team = play.teams.find((t) => t.id === teamId)?.name ?? '?';

  if (board.clearedAt !== null) {
    const seconds = Math.round((board.clearedAt - play.state.openedAt) / 1000);
    return __('**%1** cleared the board in %2s!', team, String(seconds));
  }

  const safeTotal = TILES - play.state.mines.length;
  return __('**%1**: %2 of %3 safe tiles found · %4 mines hit', team, String(safeFound(board)), String(safeTotal), String(board.minesHit));
}

/** The text under a board: the action log, then the deadline or how it ended. */
function boardFooter(play: Play<State>, teamId: number, closed: boolean) {
  const board = boardFor(play.state, teamId);
  const log = board.log.slice(-LOG_LINES).map(logLine);
  const hidden = board.log.length - log.length;
  const lines = hidden > 0 ? [`-# ${__('%1 earlier digs', String(hidden))}`, ...log] : log;

  if (board.clearedAt !== null || closed) {
    lines.push(`## ${statusLine(play, teamId)}`);
  } else {
    const deadline = `<t:${Math.floor(play.closesAt / 1000)}:R>`;
    lines.push(`## ${__('You must finish clearing the field %1', deadline)}`);
  }

  return lines.join('\n');
}

/** A team's board in a private message, for teams sharing the event channel. */
function privateBoard(play: Play<State>, teamId: number, note?: string): PlayView {
  const board = boardFor(play.state, teamId);

  return {
    text: note,
    rows: boardRows(play.state, board, 'private', board.clearedAt !== null),
    after: boardFooter(play, teamId, false),
  };
}

// ───────────── Digging ─────────────

interface DigResult {
  /** A message for the digger, or undefined for a quiet dig. */
  note?: string;
  /** Players whose score changed. */
  changed: string[];
}

/** One dig. Everything here is synchronous, so two players can't dig the same tile at once. */
function dig(play: Play<State>, interaction: PlayInteraction, teamId: number, tile: number): DigResult {
  const { state } = play;
  const rule = rules(play.content.data);
  const board = boardFor(state, teamId);
  const userId = interaction.user.id;
  const now = Date.now();

  if (board.clearedAt !== null) return { note: __('Your team has already cleared the board.'), changed: [] };

  const waitMs = (nextDigAt.get(`${play.runId}:${userId}`) ?? 0) - now;
  if (waitMs > 0) {
    return { note: __('You can dig again in %1s. Get a teammate to dig meanwhile!', String(Math.ceil(waitMs / 1000))), changed: [] };
  }

  if (board.revealed[tile]) return { note: __('That tile has already been dug.'), changed: [] };

  const isMine = state.mines.includes(tile);
  board.revealed[tile] = isMine ? 'mine' : 'safe';

  state.players[userId] = play.player(interaction);
  board.log.push({
    name: state.players[userId].displayName,
    tile,
    mine: isMine,
    count: isMine ? 0 : minesAround(state, tile),
  });
  if (!board.helpers.includes(userId)) board.helpers.push(userId);

  const cooldown = cooldownMs(state.mines.length) * (isMine ? MINE_COOLDOWN_FACTOR : 1);
  nextDigAt.set(`${play.runId}:${userId}`, now + cooldown);

  if (isMine) {
    board.minesHit++;
    state.scores[userId] = (state.scores[userId] ?? 0) - rule.minePenalty;
    return { note: __('Boom! You hit a mine and lost %1 points. Your next dig takes longer.', String(rule.minePenalty)), changed: [userId] };
  }

  state.scores[userId] = (state.scores[userId] ?? 0) + rule.tilePoints;

  const cleared = safeFound(board) === TILES - state.mines.length;
  if (!cleared) return { changed: [userId] };

  // Board cleared: the bonus is split between everyone who dug on it.
  board.clearedAt = now;
  const share = Math.floor(rule.clearBonus / board.helpers.length);

  for (const helper of board.helpers) {
    state.scores[helper] = (state.scores[helper] ?? 0) + share;
  }

  return { note: __('Board cleared! Everyone who helped earns %1 bonus points.', String(share)), changed: board.helpers };
}

const allCleared = (play: Play<State>) => play.teams.every((t) => boardFor(play.state, t.id).clearedAt !== null);

// ───────────── Event ─────────────

export default defineEventType<State>({
  name: 'minesweeper',
  label: 'Minesweeper',
  description: 'Clear your team\'s minefield together before time runs out.',

  fields: [
    { key: 'mines', label: 'Mines', type: 'text', help: 'How many mines, 1 to 12. Default 5.' },
    { key: 'tilePoints', label: 'Points per tile', type: 'text', help: 'Points for each safe tile dug. Default 2.' },
    { key: 'minePenalty', label: 'Mine penalty', type: 'text', help: 'Points lost for hitting a mine. Default 5.' },
    { key: 'clearBonus', label: 'Clear bonus', type: 'text', help: 'Split between everyone who helped clear a board. Default 20.' },
  ],

  mode: 'points',
  duration: DURATION_SECONDS,
  input: { kind: 'custom' },

  prepare: (content) => {
    const tiles = Array.from({ length: TILES }, (_, i) => i);

    return {
      mines: shuffled(tiles).slice(0, rules(content.data).mines),
      boards: {},
      scores: {},
      players: {},
      openedAt: 0,
    };
  },

  prompt: (content) => {
    const seconds = Math.ceil(cooldownMs(rules(content.data).mines) / 1000);

    return [
      __('Each member of a team can click a tile on a shared board, with a cooldown of %1s between clicks.', String(seconds)),
      __('You must work together as a team to clear the minefield.'),
    ].join('\n');
  },

  view(play, teamId, closed) {
    // A team channel shows that team's board, revealed once it's finished.
    if (teamId !== null) {
      const board = boardFor(play.state, teamId);

      return {
        rows: boardRows(play.state, board, 'public', closed || board.clearedAt !== null),
        after: boardFooter(play, teamId, closed),
      };
    }

    // The shared channel can't fit a board per team, so each player opens their team's privately.
    return {
      text: play.teams.map((t) => statusLine(play, t.id)).join('\n'),
      rows: [[{ label: __('Open my team\'s board'), action: 'board', style: 'Primary' }]],
    };
  },

  async onAction(play, interaction, action, args) {
    const teamId = await play.requireTeam(interaction);
    if (teamId === null) return;

    if (action === 'board') {
      return play.reply(interaction, privateBoard(play, teamId));
    }

    const tile = Number(args[0]);
    const fromPrivateBoard = args[1] === 'private';
    if (action !== 'dig' || !Number.isInteger(tile) || tile < 0 || tile >= TILES) return;

    const result = dig(play, interaction, teamId, tile);

    // Answer the press first (Discord allows three seconds), then save the scores.
    if (fromPrivateBoard && !interaction.isModalSubmit()) {
      await play.update(interaction, privateBoard(play, teamId, result.note));
    } else if (result.note) {
      await play.reply(interaction, { text: result.note });
    }

    if (!result.changed.length) return;

    play.refresh();
    play.save();

    await Promise.all(result.changed.map((userId) => play.score(play.state.players[userId]!, play.state.scores[userId]!)));

    if (allCleared(play)) play.end();
  },

  onOpen(play) {
    if (play.state.openedAt) return;

    play.state.openedAt = Date.now();
    play.save();
  },
});
