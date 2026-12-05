/**
 * The shape of raid data stored as JSON in D1. The bot keeps its own copy of these types
 * (bot/modules/raids/lib/types.ts), so change both together.
 */

export const CHARACTERISTICS = ['strength', 'agility', 'intelligence', 'luck', 'perception'] as const;
export type Characteristic = typeof CHARACTERISTICS[number];

/** What a skill check can test. A Universal check adds the class's Universal modifier twice, as v1 did. */
export const CHECK_CHARACTERISTICS = ['universal', ...CHARACTERISTICS] as const;
export type CheckCharacteristic = typeof CHECK_CHARACTERISTICS[number];

/** A class's bonus to each characteristic. Universal is added to every skill check. */
export type Modifiers = Record<Characteristic | 'universal', number>;

export type OptionKind = 'check' | 'pass' | 'fail';

export interface RaidOption {
  /** Short name in the select menu. */
  label: string;
  emoji: string;
  kind: OptionKind;
  characteristic: CheckCharacteristic;
  difficulty: number;
  /** Shown privately when a player picks it. */
  selection: string;
  /** Shown privately with the roll when the round resolves. */
  pass: string;
  fail: string;
}

export interface RaidRound {
  name: string;
  opening: string;
  preResult: string;
  postResult: string;
  options: RaidOption[];
}

export type BossMode = 'none' | 'hp' | 'puzzle';

export interface RaidEncounter {
  title: string;
  intro: string;
  ending: string;
  /** What the overlay's bar shows during this encounter: boss health falling, or a puzzle filling up. */
  boss: BossMode;
  bossLabel: string;
  rounds: RaidRound[];
}

export interface RaidData {
  intro: string;
  ending: string;
  encounters: RaidEncounter[];
}

export interface RaidTimings {
  classSeconds: number;
  choiceSeconds: number;
  roundGapSeconds: number;
  encounterGapSeconds: number;
}

/** The raid's point total, split between players by how many checks they passed. */
export interface RaidScoring {
  total: number;
}

export interface RaidClassSnapshot {
  id: number;
  name: string;
  description: string;
  colour: number;
  /** Emoji, used where an image can't be shown (select menus) or when there is no image. */
  icon: string;
  /** Absolute image URL, or null. */
  image: string | null;
  modifiers: Modifiers;
}

/** Everything a run needs, copied when it starts, so later edits on the website cannot change it mid-raid. */
export interface RaidSnapshot {
  name: string;
  data: RaidData;
  timings: RaidTimings;
  scoring: RaidScoring;
  classes: RaidClassSnapshot[];
}

/**
 * What the raid overlay shows. null hides it. It is also used for on-screen messages from the
 * website when no raid is running, with no bar or timer.
 */
export interface RaidOverlay {
  boss: { mode: BossMode; label: string; teams: { teamId: number; name: string; colour: number; percent: number }[] };
  message: {
    announcement: string;
    /** When the announcement stops showing (ms). Missing or null: it stays. */
    announcementUntil?: number | null;
    title: string;
    subtitle: string;
  };
  timer: { mode: 'none' | 'running' | 'paused'; startsAt: number | null; endsAt: number | null };
  /** When the whole overlay hides itself (ms), such as a few seconds after a raid ends. */
  hideAt?: number | null;
}

/** How long the overlay lingers on "Raid Starting", "Raid Ending" and "Raid Cancelled". */
export const OVERLAY_LINGER_MS = 10_000;

export type RaidStatus = 'running' | 'finished' | 'cancelled';
