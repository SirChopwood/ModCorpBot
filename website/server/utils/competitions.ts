import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';

/** Shared by bot routes and the admin panel so both validate the same way. */

export async function createCompetition(db: DB, guildId: string, rawName: string) {
  const name = rawName?.trim();
  if (!name) throw createError({ statusCode: 400, message: 'Give the competition a name' });

  if (await activeCompetition(db, guildId)) {
    throw createError({ statusCode: 409, message: 'This server already has an active competition. End it first.' });
  }

  const [competition] = await db.insert(schema.competitions)
    .values({ guildId, name })
    .returning();

  return competition!;
}

export interface CompetitionPatch {
  name?: string;
  signupsOpen?: boolean;
  autoEvents?: boolean;
  eventInterval?: number;
  eventJitter?: number;
  /** Minutes after midnight UTC. Both null turns quiet hours off. */
  quietStart?: number | null;
  quietEnd?: number | null;
  end?: boolean;
}

export async function updateCompetition(event: H3Event, db: DB, id: number, patch: CompetitionPatch) {
  const set: Partial<typeof schema.competitions.$inferInsert> = {};

  if (patch.name?.trim()) set.name = patch.name.trim();
  if (typeof patch.signupsOpen === 'boolean') set.signupsOpen = patch.signupsOpen;
  if (typeof patch.autoEvents === 'boolean') set.autoEvents = patch.autoEvents;

  if (patch.eventInterval !== undefined) {
    if (!Number.isInteger(patch.eventInterval) || patch.eventInterval < 1) {
      throw createError({ statusCode: 400, message: 'Interval must be at least 1 minute' });
    }
    set.eventInterval = patch.eventInterval;
  }

  if (patch.eventJitter !== undefined) {
    if (!Number.isInteger(patch.eventJitter) || patch.eventJitter < 0) {
      throw createError({ statusCode: 400, message: 'Random delay cannot be negative' });
    }
    set.eventJitter = patch.eventJitter;
  }

  if (patch.quietStart !== undefined || patch.quietEnd !== undefined) {
    Object.assign(set, quietHours(patch.quietStart ?? null, patch.quietEnd ?? null));
  }

  if (patch.end) {
    Object.assign(set, { status: 'ended', endsAt: new Date(), autoEvents: false, signupsOpen: false });
  }

  if (Object.keys(set).length) {
    await db.update(schema.competitions)
      .set(set)
      .where(eq(schema.competitions.id, id));
  }

  await bumpRevision(db); // the bot's event scheduler reads these settings

  const competition = await getCompetition(db, id);
  await publishLive(event, topics.competition(id), { type: 'competition', competition });

  return competition;
}

const MINUTES_PER_DAY = 1440;

const isMinuteOfDay = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < MINUTES_PER_DAY;

/** Checks a quiet hours range. Both null, or the same start and end, turns quiet hours off. */
function quietHours(start: number | null, end: number | null) {
  const off = { quietStart: null, quietEnd: null };
  if (start === null && end === null) return off;

  if (!isMinuteOfDay(start) || !isMinuteOfDay(end)) {
    throw createError({ statusCode: 400, message: 'Quiet hours need a start and an end time' });
  }

  return start === end ? off : { quietStart: start, quietEnd: end };
}

export interface TeamInput {
  name?: string;
  colour?: number | string;
  roleId?: string | null;
  channelId?: string | null;
  imageLarge?: string | null;
  imageSmall?: string | null;
}

export function parseColour(c: number | string | undefined) {
  if (c === undefined) return undefined;

  const n = typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16);
  if (!Number.isInteger(n) || n < 0 || n > 0xffffff) {
    throw createError({ statusCode: 400, message: 'Colour must be a hex value like #ff8800' });
  }

  return n;
}

export async function addTeam(db: DB, competitionId: number, input: TeamInput) {
  const name = input.name?.trim();
  if (!name) throw createError({ statusCode: 400, message: 'Give the team a name' });

  const [team] = await db.insert(schema.teams)
    .values({
      competitionId,
      name,
      colour: parseColour(input.colour) ?? 0x5865f2,
      roleId: input.roleId || null,
      channelId: input.channelId || null,
      imageLarge: input.imageLarge || null,
      imageSmall: input.imageSmall || null,
    })
    .returning();

  return team!;
}

export async function updateTeam(db: DB, teamId: number, input: TeamInput) {
  const set: Partial<typeof schema.teams.$inferInsert> = {};

  if (input.name?.trim()) set.name = input.name.trim();

  const colour = parseColour(input.colour);
  if (colour !== undefined) set.colour = colour;

  // Optional links: undefined leaves them alone, an empty value clears them.
  for (const key of ['roleId', 'channelId', 'imageLarge', 'imageSmall'] as const) {
    if (input[key] !== undefined) set[key] = input[key] || null;
  }

  requireChanges(set);

  const [team] = await db.update(schema.teams)
    .set(set)
    .where(eq(schema.teams.id, teamId))
    .returning();
  if (!team) throw createError({ statusCode: 404, message: 'Team not found' });

  return team;
}
