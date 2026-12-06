import { __ } from '../../../src/sdk.ts';
import type { Play, PlayerRef } from '../lib/play.ts';
import { defineEventType } from '../lib/registry.ts';
import { numberField } from '../lib/text.ts';

/**
 * Double or Nothing, decided by team vote. The event runs in rounds (15 seconds by default).
 * Each round, every team votes to roll the die or bank:
 *
 *   roll: anything above the bust number doubles the team's points; the bust number or lower
 *         loses them, and the counter starts again;
 *   bank: the points are saved, and the counter starts again.
 *
 * The majority decides when the round ends; a tie banks, and a team with no votes sits the round
 * out. After the last round, whatever is on each counter is banked automatically. Banked points
 * are shared equally between the team's voters.
 *
 * Every round stays on the message as a history, during the event and after it ends.
 */

// ───────────── Rules ─────────────

interface Rules {
  sides: number;
  bustOn: number;
  startPoints: number;
  roundSeconds: number;
  rounds: number;
}

function rules(data: Record<string, unknown>): Rules {
  const sides = numberField(data, 'sides', 6, 2, 20);

  return {
    sides,
    bustOn: numberField(data, 'bustOn', 1, 1, sides - 1),
    startPoints: numberField(data, 'startPoints', 1, 1, 1000),
    roundSeconds: numberField(data, 'roundSeconds', 15, 10, 60),
    rounds: numberField(data, 'rounds', 8, 2, 20),
  };
}

/** A little time after the last round, so its result is shown before the event closes. */
const CLOSING_SECONDS = 5;

/** The shared channel shows several teams, so it keeps only each team's latest rounds. */
const SHARED_HISTORY = 3;

// ───────────── State ─────────────

type Vote = 'roll' | 'bank';

/** One line of a team's history: the round's votes and what happened. */
interface HistoryEntry {
  /** The round number, or 0 for the automatic bank at the end. */
  round: number;
  roll: number;
  bank: number;
  outcome: string;
}

interface TeamState {
  /** The points riding on the next roll. */
  counter: number;
  banked: number;
  busts: number;
  /** This round's votes: user ID → vote. Cleared when the round ends. */
  votes: Record<string, Vote>;
  /** Everyone who has voted this event, who share the banked points. */
  voters: string[];
  history: HistoryEntry[];
}

interface State extends Record<string, unknown> {
  /** The current round, from 1. */
  round: number;
  /** When the current round's votes close, in ms. */
  roundEndsAt: number;
  /** True once the last round is settled and the counters are banked. */
  over: boolean;
  /** Team ID → that team's game. */
  teams: Record<string, TeamState>;
  /** User ID → player, to score their share when their team banks. */
  players: Record<string, PlayerRef>;
}

function teamFor(play: Play<State>, teamId: number) {
  const key = String(teamId);
  const start = rules(play.content.data).startPoints;

  play.state.teams[key] ??= { counter: start, banked: 0, busts: 0, votes: {}, voters: [], history: [] };
  return play.state.teams[key];
}

function countVotes(team: TeamState) {
  const votes = Object.values(team.votes);

  return {
    roll: votes.filter((v) => v === 'roll').length,
    bank: votes.filter((v) => v === 'bank').length,
  };
}

/** "1 point", "8 points" */
const points = (n: number) => (n === 1 ? __('1 point') : __('%1 points', String(n)));

const rollDie = (sides: number) => 1 + Math.floor(Math.random() * sides);

// ───────────── Rounds ─────────────

/** Runs the round's end at the right time. Called on open, after a restart, and after each round. */
function scheduleRound(play: Play<State>) {
  const wait = Math.max(0, play.state.roundEndsAt - Date.now());
  play.later(wait, () => endRound(play));
}

/** Settles every team's vote, then starts the next round, or banks everything and ends the event. */
async function endRound(play: Play<State>) {
  const { state } = play;
  const rule = rules(play.content.data);
  const banked: TeamState[] = [];

  for (const team of Object.values(state.teams)) {
    const decision = settleVote(team, state.round, rule);
    if (decision === 'bank') banked.push(team);
  }

  if (state.round < rule.rounds) {
    state.round++;
    state.roundEndsAt = Date.now() + rule.roundSeconds * 1000;
    scheduleRound(play);
  } else {
    autoBank(state);
    state.over = true;
  }

  play.refresh();
  play.save();

  // At the end every team's total may have changed; otherwise only the teams that banked.
  await payOut(play, state.over ? Object.values(state.teams) : banked);

  if (state.over) play.end();
}

/** Applies one team's vote: roll, bank, or nothing if nobody voted. A tie banks. */
function settleVote(team: TeamState, round: number, rule: Rules): Vote | null {
  const { roll, bank } = countVotes(team);
  const entry = (outcome: string) => team.history.push({ round, roll, bank, outcome });
  team.votes = {};

  if (roll === 0 && bank === 0) {
    entry(__('No votes, so nothing happened'));
    return null;
  }

  if (bank >= roll) {
    entry(__('Banked %1', points(team.counter)));
    team.banked += team.counter;
    team.counter = rule.startPoints;
    return 'bank';
  }

  const rolled = rollDie(rule.sides);

  if (rolled <= rule.bustOn) {
    entry(__('Rolled a %1, losing %2', String(rolled), points(team.counter)));
    team.counter = rule.startPoints;
    team.busts++;
  } else {
    team.counter *= 2;
    entry(__('Rolled a %1, doubling to %2', String(rolled), String(team.counter)));
  }

  return 'roll';
}

/** After the last round: whatever is on each counter is banked. */
function autoBank(state: State) {
  for (const team of Object.values(state.teams)) {
    team.history.push({ round: 0, roll: 0, bank: 0, outcome: __('Auto-banked %1', points(team.counter)) });
    team.banked += team.counter;
    team.counter = 0;
  }
}

/** Shares each team's banked total equally between its voters, and records their points. */
async function payOut(play: Play<State>, teams: TeamState[]) {
  const scores: Promise<boolean>[] = [];

  for (const team of teams) {
    if (!team.voters.length) continue;

    const share = Math.floor(team.banked / team.voters.length);

    for (const userId of team.voters) {
      scores.push(play.score(play.state.players[userId]!, share));
    }
  }

  await Promise.all(scores);
}

// ───────────── Drawing ─────────────

/** "### Round 1 - Roll 3 | Bank 2" then "*Rolled a 4, doubling to 2*" */
function historyLines(entries: HistoryEntry[]) {
  return entries.map((e) => {
    const heading = e.round
      ? __('Round %1 - Roll %2 | Bank %3', String(e.round), String(e.roll), String(e.bank))
      : __('End of the game');

    return `### ${heading}\n*${e.outcome}*`;
  });
}

/** "Counter **8** · Banked **20** · Votes so far: Roll 2 | Bank 1" */
function teamStatus(team: TeamState, over: boolean) {
  if (over) return __('Banked **%1** points in total.', String(team.banked));

  const { roll, bank } = countVotes(team);
  return [
    __('Counter **%1**', String(team.counter)),
    __('Banked **%1**', String(team.banked)),
    __('Votes so far: Roll %1 | Bank %2', String(roll), String(bank)),
  ].join(' · ');
}

/** One team's part of the message: its history and where it stands. */
function teamSection(play: Play<State>, teamId: number, shared: boolean) {
  const team = teamFor(play, teamId);
  const entries = shared ? team.history.slice(-SHARED_HISTORY) : team.history;
  const heading = shared ? [`## ${play.teams.find((t) => t.id === teamId)?.name ?? '?'}`] : [];

  return [...heading, ...historyLines(entries), `-# ${teamStatus(team, play.state.over)}`].join('\n');
}

/** "## Round 4 of 8 - Vote closes in 8 seconds", or the end. */
function roundHeading(play: Play<State>, closed: boolean) {
  const rule = rules(play.content.data);

  if (closed || play.state.over) return `## ${__('Game over')}`;

  const closes = `<t:${Math.floor(play.state.roundEndsAt / 1000)}:R>`;
  return `## ${__('Round %1 of %2 - Vote closes %3', String(play.state.round), String(rule.rounds), closes)}`;
}

// ───────────── Event ─────────────

export default defineEventType<State>({
  name: 'double-or-nothing',
  label: 'Double or Nothing',
  description: 'Vote with your team: roll to double your points, or bank them before you lose them.',

  fields: [
    { key: 'sides', label: 'Die sides', type: 'text', help: '2 to 20. Default 6.' },
    { key: 'bustOn', label: 'Lose on', type: 'text', help: 'Rolling this number or lower loses the points. Default 1.' },
    { key: 'startPoints', label: 'Starting points', type: 'text', help: 'Where the counter starts, and starts again. Default 1.' },
    { key: 'roundSeconds', label: 'Seconds per round', type: 'text', help: 'Voting time each round, 10 to 60. Default 15.' },
    { key: 'rounds', label: 'Rounds', type: 'text', help: '2 to 20. Default 8.' },
  ],

  mode: 'points',
  input: { kind: 'custom' },

  duration: (content) => {
    const rule = rules(content.data);
    return rule.rounds * rule.roundSeconds + CLOSING_SECONDS;
  },

  prepare: () => ({ round: 1, roundEndsAt: 0, over: false, teams: {}, players: {} }),

  prompt: (content) => {
    const rule = rules(content.data);

    return [
      __('Every %1s, choose if your team will **roll** the dice or **bank** the points.', String(rule.roundSeconds)),
      `- ${__('Rolling will roll a D%1. If you get a %2 or lower, you lose. Otherwise the points double.', String(rule.sides), String(rule.bustOn))}`,
      `- ${__('Banking your points will save them but reset your counter.')}`,
      `- ${__('Whatever is left after the last round is banked automatically.')}`,
    ].join('\n');
  },

  view(play, teamId, closed) {
    // A team channel shows only that team, so rivals can't see how daring the others are.
    const shared = teamId === null;
    const shown = shared ? play.teams.map((t) => t.id) : [teamId];
    const sections = shown.map((id) => teamSection(play, id, shared));

    return {
      text: [...sections, roundHeading(play, closed)].join('\n'),
      rows: [[
        { label: __('Roll the Dice'), action: 'vote', args: ['roll'], style: 'Primary' },
        { label: __('Bank Points'), action: 'vote', args: ['bank'], style: 'Success' },
      ]],
    };
  },

  async onAction(play, interaction, action, args) {
    const vote = args[0];
    if (action !== 'vote' || (vote !== 'roll' && vote !== 'bank')) return;
    if (play.state.over) return;

    const teamId = await play.requireTeam(interaction);
    if (teamId === null) return;

    const team = teamFor(play, teamId);
    const userId = interaction.user.id;

    team.votes[userId] = vote;
    play.state.players[userId] = play.player(interaction);
    if (!team.voters.includes(userId)) team.voters.push(userId);

    play.refresh();
    play.save();

    const text = vote === 'roll' ? __('You voted to **roll**.') : __('You voted to **bank**.');
    return play.reply(interaction, { text: `${text}\n-# ${__('You can change your vote until the round ends.')}` });
  },

  onOpen(play) {
    // First open: start round 1 now. After a restart: carry on with the saved round.
    if (!play.state.roundEndsAt) {
      play.state.roundEndsAt = Date.now() + rules(play.content.data).roundSeconds * 1000;
      play.save();
    }

    if (!play.state.over) scheduleRound(play);
  },
});
