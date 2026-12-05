import type { H3Event } from 'h3';
import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import {
  CHARACTERISTICS,
  CHECK_CHARACTERISTICS,
  OVERLAY_LINGER_MS,
  type BossMode,
  type CheckCharacteristic,
  type Modifiers,
  type OptionKind,
  type RaidData,
  type RaidEncounter,
  type RaidOption,
  type RaidRound,
  type RaidOverlay,
  type RaidScoring,
  type RaidSnapshot,
  type RaidTimings,
} from '../database/raid-types';

export const RAIDS_MANAGE = 'raids.manage';

// ───────────── Input helpers ─────────────

/** A whole number clamped to a range, or the fallback when the input is not a number. */
const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

/** Trimmed text, cut to a maximum length. */
const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);

const bad = (message: string) => createError({ statusCode: 400, message });

/** True for a plain JSON object (not null, not an array). */
export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A request body as an object, so a missing or non-object body cannot crash a route. */
export function asRecord(v: unknown): Record<string, unknown> {
  return isRecord(v) ? v : {};
}

/** An id from the URL or a body. Anything that is not a positive whole number cannot exist, so it is a 404. */
export function requireId(value: unknown, what: string) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw createError({ statusCode: 404, message: `${what} not found` });

  return id;
}

/** An encounter and round index from a request: whole numbers from 0. */
export function readRoundKey(input: { encounter?: unknown; round?: unknown }) {
  const encounter = Number(input.encounter);
  const round = Number(input.round);

  const valid = Number.isSafeInteger(encounter) && encounter >= 0
    && Number.isSafeInteger(round) && round >= 0;
  if (!valid) throw bad('Expected encounter and round as whole numbers');

  return { encounter, round };
}

// ───────────── Classes ─────────────

/** Discord select menus hold 25 options, and the bot's class picker is one. */
export const MAX_CLASSES = 25;

interface DefaultClass {
  name: string;
  description: string;
  colour: number;
  icon: string;
  image: string | null;
  modifiers: Modifiers;
}

/** The seven classes from the v1 raid bot, copied exactly. */
export const DEFAULT_CLASSES: DefaultClass[] = [
  {
    name: 'Warrior',
    description: 'A disciplined frontline fighter with balanced combat skills.',
    colour: 0x12a0e3,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelWarrior.png',
    modifiers: { universal: 2, strength: 3, agility: 1, intelligence: -2, luck: -1, perception: 1 },
  },
  {
    name: 'Berserker',
    description: 'An unstoppable force driven by fury, sacrificing finesse for raw power.',
    colour: 0xcd0e0e,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelBerserker.png',
    modifiers: { universal: 1, strength: 3, agility: 1, intelligence: -3, luck: -1, perception: 2 },
  },
  {
    name: 'Assassin',
    description: 'A silent killer who strikes from the shadows with deadly precision.',
    colour: 0xb0f510,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelAssassin.png',
    modifiers: { universal: 1, strength: -1, agility: 3, intelligence: 1, luck: 2, perception: -3 },
  },
  {
    name: 'Sorcerer',
    description: 'A master of arcane power whose magical prowess comes at a physical cost.',
    colour: 0x9b12d2,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelSorcerer.png',
    modifiers: { universal: 2, strength: -2, agility: -2, intelligence: 4, luck: 1, perception: -1 },
  },
  {
    name: 'Archer',
    description: 'An expert marksman with keen aim and swift reflexes.',
    colour: 0x00702f,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelArcher.png',
    modifiers: { universal: 1, strength: -1, agility: 4, intelligence: 0, luck: -1, perception: 2 },
  },
  {
    name: 'Cleric',
    description: 'A devoted healer whose faith grants resilience and wisdom.',
    colour: 0xf1c40f,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelCleric.png',
    modifiers: { universal: 3, strength: -1, agility: -2, intelligence: 1, luck: 2, perception: -2 },
  },
  {
    name: 'Alchemist',
    description: 'A brilliant inventor who relies on preparation, knowledge, and experimentation.',
    colour: 0xdb720e,
    icon: '',
    image: 'https://louismayes.xyz/images/modcorp/raids/PixelAlchemist.png',
    modifiers: { universal: 1, strength: -2, agility: 0, intelligence: 4, luck: -1, perception: 2 },
  },
];

const WEB_LINK = /^https?:\/\/\S+$/i;

/** An uploaded file's key, as made by the uploads route: g/<guildId>/<uuid>.<ext>. */
const UPLOAD_KEY = /^g\/(\d+)\/[\w-]+\.(png|jpe?g|gif|webp)$/;

/** A class image as an absolute URL: a full link is kept, an uploaded file's key becomes its URL. */
export function classImageUrl(event: H3Event, image: string | null | undefined) {
  if (!image) return null;

  const isLink = /^https?:\/\//i.test(image);

  return isLink ? image : uploadUrl(event, image);
}

/** A server's classes in display order. */
function classesOf(db: DB, guildId: string) {
  return db.select()
    .from(schema.raidClasses)
    .where(eq(schema.raidClasses.guildId, guildId))
    .orderBy(asc(schema.raidClasses.sort), asc(schema.raidClasses.id));
}

/** The seven defaults as rows for one server. */
function defaultClassRows(guildId: string) {
  return DEFAULT_CLASSES.map((c, i) => ({ guildId, sort: i, ...c }));
}

/** A server's classes in display order. The seven defaults are added the first time. */
export async function guildClasses(db: DB, guildId: string) {
  const existing = await classesOf(db, guildId);
  if (existing.length) return existing;

  await insertMany(db, schema.raidClasses, defaultClassRows(guildId));

  return classesOf(db, guildId);
}

/**
 * Replaces a server's classes with the seven defaults. Raids already running keep their own copy.
 * The delete and the insert run as one batch, so a failure cannot leave the server with no classes.
 * Seven rows fit well under D1's 100-parameter limit, so one insert statement is enough.
 */
export async function restoreDefaultClasses(db: DB, guildId: string) {
  await db.batch([
    db.delete(schema.raidClasses).where(eq(schema.raidClasses.guildId, guildId)),
    db.insert(schema.raidClasses).values(defaultClassRows(guildId)),
  ]);

  return classesOf(db, guildId);
}

/** A raid class by id, or 404. */
export async function requireRaidClass(db: DB, value: unknown) {
  const id = requireId(value, 'Class');

  const row = await db.query.raidClasses.findFirst({ where: eq(schema.raidClasses.id, id) });
  if (!row) throw createError({ statusCode: 404, message: 'Class not found' });

  return row;
}

/** A class's modifiers, each a whole number from -10 to 10 (missing ones are 0). */
export function cleanModifiers(input: unknown): Modifiers {
  const m = asRecord(input);
  const out = { universal: clampInt(m.universal, -10, 10, 0) } as Modifiers;

  for (const c of CHARACTERISTICS) out[c] = clampInt(m[c], -10, 10, 0);

  return out;
}

/** A class image: a web link, or a file uploaded to this server. Empty means no image. */
function cleanClassImage(input: unknown, guildId: string) {
  const image = text(input, 500);
  if (!image || WEB_LINK.test(image)) return image || null;

  const upload = UPLOAD_KEY.exec(image);
  if (upload?.[1] !== guildId) throw bad('The image must be a link or an image uploaded to this server');

  return image;
}

/** Checks a class from the editor for one server, and fills in defaults. */
export function cleanClass(body: unknown, guildId: string) {
  const input = asRecord(body);

  const name = text(input.name, 40);
  if (!name) throw bad('A class needs a name');

  const colourInput = input.colour ?? undefined;
  const colour = parseColour(colourInput as string | number | undefined) ?? 0x5865f2;

  return {
    name,
    description: text(input.description, 300),
    colour,
    icon: text(input.icon, 64),
    image: cleanClassImage(input.image, guildId),
    modifiers: cleanModifiers(input.modifiers),
    sort: clampInt(input.sort, 0, 1000, 0),
  };
}

// ───────────── Raid content ─────────────

export const DEFAULT_TIMINGS: RaidTimings = { classSeconds: 300, choiceSeconds: 180, roundGapSeconds: 180, encounterGapSeconds: 300 };
export const DEFAULT_SCORING: RaidScoring = { total: 500 };

const OPTION_KINDS: OptionKind[] = ['check', 'pass', 'fail'];

/**
 * The largest raid the editor can save, measured as JSON. D1 refuses rows over about 2 MB,
 * and a run's snapshot holds the raid plus the server's classes, so this leaves room for both.
 */
const MAX_RAID_DATA_BYTES = 1_000_000;

const BOSS_MODES: BossMode[] = ['none', 'hp', 'puzzle'];

/** Discord select menus hold 25 options, and a round's choices are one. */
const MAX_OPTIONS = 25;

/** One option of a round. `where` names the round for error messages. */
function cleanOption(input: unknown, index: number, where: string): RaidOption {
  const o = asRecord(input);

  const label = text(o.label, 80);
  if (!label) throw bad(`${where}: option ${index + 1} needs a label`);

  const kind = OPTION_KINDS.includes(o.kind as OptionKind) ? o.kind as OptionKind : 'check';

  const knownCharacteristic = (CHECK_CHARACTERISTICS as readonly unknown[]).includes(o.characteristic);
  const characteristic = knownCharacteristic ? o.characteristic as CheckCharacteristic : 'strength';

  return {
    label,
    emoji: text(o.emoji, 64),
    kind,
    characteristic,
    difficulty: clampInt(o.difficulty, 0, 40, 10),
    selection: text(o.selection, 1000),
    pass: text(o.pass, 1000),
    fail: text(o.fail, 1000),
  };
}

/** One round of an encounter. `where` names the encounter for error messages. */
function cleanRound(input: unknown, index: number, where: string): RaidRound {
  const r = asRecord(input);
  const roundWhere = `${where}, round ${index + 1}`;

  const options = Array.isArray(r.options) ? r.options : [];
  if (!options.length) throw bad(`${roundWhere} needs at least one option`);
  if (options.length > MAX_OPTIONS) throw bad(`${roundWhere} has more than ${MAX_OPTIONS} options`);

  return {
    name: text(r.name, 100) || `Round ${index + 1}`,
    opening: text(r.opening, 3000),
    preResult: text(r.preResult, 3000),
    postResult: text(r.postResult, 3000),
    options: options.map((o: unknown, i) => cleanOption(o, i, roundWhere)),
  };
}

/** One encounter of a raid. */
function cleanEncounter(input: unknown, index: number): RaidEncounter {
  const e = asRecord(input);
  const where = `Encounter ${index + 1}`;

  const rounds = Array.isArray(e.rounds) ? e.rounds : [];
  if (!rounds.length) throw bad(`${where} needs at least one round`);

  const boss = BOSS_MODES.includes(e.boss as BossMode) ? e.boss as BossMode : 'none';

  return {
    title: text(e.title, 100) || where,
    intro: text(e.intro, 3000),
    ending: text(e.ending, 3000),
    boss,
    bossLabel: text(e.bossLabel, 60),
    rounds: rounds.map((r: unknown, i) => cleanRound(r, i, where)),
  };
}

/**
 * Checks a raid from the editor and fills in defaults. Text limits follow Discord's:
 * select menus allow 25 options with 100-character labels.
 */
export function cleanRaid(body: unknown) {
  const input = asRecord(body);

  const name = text(input.name, 80);
  if (!name) throw bad('The raid needs a name');

  const data = asRecord(input.data);
  const encounters = Array.isArray(data.encounters) ? data.encounters : [];
  if (!encounters.length) throw bad('Add at least one encounter');

  const cleanData: RaidData = {
    intro: text(data.intro, 3000),
    ending: text(data.ending, 3000),
    encounters: encounters.map((e: unknown, i) => cleanEncounter(e, i)),
  };

  const dataBytes = new TextEncoder().encode(JSON.stringify(cleanData)).length;
  if (dataBytes > MAX_RAID_DATA_BYTES) throw bad('This raid is too big to save. Try splitting it into two raids.');

  const t = asRecord(input.timings) as Partial<RaidTimings>;
  const timings: RaidTimings = {
    classSeconds: clampInt(t.classSeconds, 10, 3600, DEFAULT_TIMINGS.classSeconds),
    choiceSeconds: clampInt(t.choiceSeconds, 10, 3600, DEFAULT_TIMINGS.choiceSeconds),
    roundGapSeconds: clampInt(t.roundGapSeconds, 0, 3600, DEFAULT_TIMINGS.roundGapSeconds),
    encounterGapSeconds: clampInt(t.encounterGapSeconds, 0, 3600, DEFAULT_TIMINGS.encounterGapSeconds),
  };

  const s = asRecord(input.scoring) as Partial<RaidScoring>;
  const scoring: RaidScoring = { total: clampInt(s.total, 0, 100000, DEFAULT_SCORING.total) };

  return { name, description: text(input.description, 500), data: cleanData, timings, scoring };
}

/** A raid from the editor by id, or 404. */
export async function requireRaidContent(db: DB, value: unknown) {
  const id = requireId(value, 'Raid');

  const row = await db.query.raidContent.findFirst({ where: eq(schema.raidContent.id, id) });
  if (!row) throw createError({ statusCode: 404, message: 'Raid not found' });

  return row;
}

// ───────────── Runs ─────────────

/** A raid run by id, or 404. */
export async function requireRaid(db: DB, value: unknown) {
  const id = requireId(value, 'Raid run');

  const raid = await db.query.raids.findFirst({ where: eq(schema.raids.id, id) });
  if (!raid) throw createError({ statusCode: 404, message: 'Raid run not found' });

  return raid;
}

/** True once any choice in the round has been rolled: the round is closed to new choices. */
export async function roundResolved(db: DB, raidId: number, encounter: number, round: number) {
  const rolled = await db.query.raidRounds.findFirst({
    columns: { userId: true },
    where: and(
      eq(schema.raidRounds.raidId, raidId),
      eq(schema.raidRounds.encounter, encounter),
      eq(schema.raidRounds.round, round),
      isNotNull(schema.raidRounds.passed),
    ),
  });

  return !!rolled;
}

/** The option a stored choice points at, from the run's snapshot. */
function optionAt(snapshot: RaidSnapshot, encounter: number, round: number, option: number) {
  return snapshot.data.encounters[encounter]?.rounds[round]?.options[option];
}

/** A fair d20, from the platform's cryptographic random source. */
function d20() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return (n! % 20) + 1;
}

/** One player's roll for an option: a d20 plus their class's bonus for a check, or a fixed outcome. */
function rollFor(option: RaidOption, mods: Modifiers | undefined) {
  if (option.kind !== 'check') {
    return { roll: null, total: null, passed: option.kind === 'pass' };
  }

  // A Universal check adds the Universal modifier twice, as v1 did.
  const characteristicBonus = mods?.[option.characteristic] ?? 0;
  const universalBonus = mods?.universal ?? 0;

  const roll = d20();
  const total = roll + characteristicBonus + universalBonus;

  return { roll, total, passed: total >= option.difficulty };
}

/**
 * Rolls every unrolled choice in a round and returns the round's results.
 *
 * Rows already rolled keep their result, so calling this again after a restart changes nothing.
 * Each write only lands on a row that is still unrolled, so two calls at once cannot roll a
 * player twice. Only a running raid rolls: once it has finished or been cancelled, the stored
 * results are returned as they are, so they always match the points awarded.
 */
export async function resolveRound(db: DB, raidId: unknown, encounter: number, round: number) {
  const raid = await requireRaid(db, raidId);
  if (raid.status !== 'running') return roundResults(db, raid.id, encounter, round);

  const pending = await db.select({ choice: schema.raidRounds, classId: schema.raidPlayers.classId })
    .from(schema.raidRounds)
    .innerJoin(schema.raidPlayers, and(
      eq(schema.raidPlayers.raidId, schema.raidRounds.raidId),
      eq(schema.raidPlayers.userId, schema.raidRounds.userId),
    ))
    .where(and(
      eq(schema.raidRounds.raidId, raid.id),
      eq(schema.raidRounds.encounter, encounter),
      eq(schema.raidRounds.round, round),
      isNull(schema.raidRounds.passed),
    ));

  const writes = [];

  for (const { choice, classId } of pending) {
    const option = optionAt(raid.snapshot, encounter, round, choice.option);
    if (!option) continue;

    const playerClass = raid.snapshot.classes.find((c) => c.id === classId);
    const result = rollFor(option, playerClass?.modifiers);

    // The option is written with the roll, so a change of mind that slips in meanwhile
    // cannot leave a row whose option and result disagree.
    const write = db.update(schema.raidRounds)
      .set({ option: choice.option, ...result })
      .where(and(
        eq(schema.raidRounds.raidId, raid.id),
        eq(schema.raidRounds.encounter, encounter),
        eq(schema.raidRounds.round, round),
        eq(schema.raidRounds.userId, choice.userId),
        isNull(schema.raidRounds.passed),
      ));

    writes.push(write);
  }

  // One batch: one round trip, and every roll in the round lands together.
  if (writes.length) await db.batch(writes as [typeof writes[number], ...typeof writes]);

  return roundResults(db, raid.id, encounter, round);
}

/** Every player's result in a round, plus passes and fails per team. */
export async function roundResults(db: DB, raidId: number, encounter: number, round: number) {
  const rows = await db.select({
    userId: schema.raidRounds.userId,
    teamId: schema.raidRounds.teamId,
    option: schema.raidRounds.option,
    roll: schema.raidRounds.roll,
    total: schema.raidRounds.total,
    passed: schema.raidRounds.passed,
    discordId: schema.users.discordId,
    displayName: schema.users.displayName,
  })
    .from(schema.raidRounds)
    .innerJoin(schema.users, eq(schema.users.id, schema.raidRounds.userId))
    .where(and(
      eq(schema.raidRounds.raidId, raidId),
      eq(schema.raidRounds.encounter, encounter),
      eq(schema.raidRounds.round, round),
    ));

  // Unrolled choices (passed is null) count for neither side.
  const teams: Record<string, { passes: number; fails: number }> = {};

  for (const r of rows) {
    if (r.passed === null) continue;

    const t = teams[r.teamId] ??= { passes: 0, fails: 0 };
    if (r.passed) t.passes++;
    else t.fails++;
  }

  return { players: rows, teams };
}

/**
 * Splits the raid's point total between players by checks passed, rounding so the parts
 * add up exactly (largest remainders get the spare points). A team scores the sum of its players.
 */
export async function raidAwards(db: DB, raidId: number, scoring: RaidScoring) {
  const choices = await db.select({
    userId: schema.raidRounds.userId,
    teamId: schema.raidRounds.teamId,
    passed: schema.raidRounds.passed,
  })
    .from(schema.raidRounds)
    .where(eq(schema.raidRounds.raidId, raidId));

  // Passes per player. A player scores for the team they were on when they first chose.
  const byPlayer = new Map<string, { teamId: number; passes: number }>();

  for (const c of choices) {
    const entry = byPlayer.get(c.userId) ?? { teamId: c.teamId, passes: 0 };
    if (c.passed) entry.passes++;

    byPlayer.set(c.userId, entry);
  }

  const players = byPlayer.size;
  const totalPasses = [...byPlayer.values()].reduce((sum, p) => sum + p.passes, 0);

  if (!totalPasses || scoring.total <= 0) {
    return { awards: [] as Award[], totalPasses, players };
  }

  // Each scoring player's exact share, rounded down for now.
  const shares = [...byPlayer.entries()]
    .filter(([, p]) => p.passes > 0)
    .map(([userId, p]) => {
      const exact = (scoring.total * p.passes) / totalPasses;
      const amount = Math.floor(exact);

      return { userId, teamId: p.teamId, amount, remainder: exact - amount };
    });

  // Rounding down leaves a few points over. They go one each to the largest remainders.
  const handedOut = shares.reduce((sum, s) => sum + s.amount, 0);
  let spare = scoring.total - handedOut;

  const byRemainder = [...shares].sort((a, b) => b.remainder - a.remainder);
  for (const s of byRemainder) {
    if (spare <= 0) break;

    s.amount++;
    spare--;
  }

  const awards: Award[] = shares
    .filter((s) => s.amount > 0)
    .map((s) => ({
      teamId: s.teamId,
      userId: s.userId,
      amount: s.amount,
      reason: 'raid',
      source: `raid:${raidId}`,
    }));

  return { awards, totalPasses, players };
}

/**
 * Checks an overlay state from the bot before it is saved and sent to overlays, so a malformed
 * one cannot break every open overlay. null (hide the overlay) is allowed.
 */
export function cleanOverlay(input: unknown): RaidOverlay | null {
  if (input === null) return null;

  const invalid = bad('Overlay must be null or { boss, message, timer }');
  if (!isRecord(input)) throw invalid;

  const { boss, message, timer } = input;
  if (!isRecord(boss) || !isRecord(message) || !isRecord(timer)) throw invalid;

  const bossOk = ['none', 'hp', 'puzzle'].includes(boss.mode as string) && Array.isArray(boss.teams);
  const messageOk = ['title', 'subtitle', 'announcement'].every((k) => typeof message[k] === 'string');
  const timerOk = ['none', 'running', 'paused'].includes(timer.mode as string);
  if (!bossOk || !messageOk || !timerOk) throw invalid;

  return input as unknown as RaidOverlay;
}

/**
 * Pushes an overlay state to the competition's open raid overlays (null hides them).
 * It is not saved here: a raid saves its own overlay, and on-screen messages live in overlay_banners.
 */
export async function publishRaidOverlay(event: H3Event, competitionId: number, overlay: RaidOverlay | null) {
  await publishLive(event, topics.raid(competitionId), { type: 'raid', at: Date.now(), overlay });
}

// ───────────── Overlay messages ─────────────

/** An overlay with only a message: no bar, no timer. */
export function messageOverlay(title: string, subtitle: string, announcement = '', hideAt: number | null = null): RaidOverlay {
  return {
    boss: { mode: 'none', label: '', teams: [] },
    message: { announcement, title, subtitle },
    timer: { mode: 'none', startsAt: null, endsAt: null },
    hideAt,
  };
}

/** The goodbye a raid's overlay shows for a few seconds before it hides: "Raid Ending" or "Raid Cancelled". */
export function farewellOverlay(raidName: string, announcement: string) {
  return messageOverlay(raidName, '', announcement, Date.now() + OVERLAY_LINGER_MS);
}

/** The website's on-screen message for a server, if one is showing. */
export async function activeBanner(db: DB, guildId: string) {
  const row = await db.query.overlayBanners.findFirst({ where: eq(schema.overlayBanners.guildId, guildId) });
  if (!row) return null;

  const expired = row.hideAt !== null && row.hideAt <= Date.now();
  if (expired) return null;

  return row;
}

/** An on-screen message as the overlay state the raid overlay draws. */
export function bannerOverlay(row: { title: string; subtitle: string; hideAt: number | null }) {
  return messageOverlay(row.title, row.subtitle, '', row.hideAt);
}

/** The newest raid in a competition, for overlays opened mid-raid. */
export async function latestRaid(db: DB, competitionId: number) {
  return db.query.raids.findFirst({
    where: eq(schema.raids.competitionId, competitionId),
    orderBy: (r, { desc }) => desc(r.id),
  });
}
