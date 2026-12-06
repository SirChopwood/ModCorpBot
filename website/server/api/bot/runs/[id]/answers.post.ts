import { eq, sql } from 'drizzle-orm';

/**
 * Stores a player's answer. The bot checks correctness (it knows the event's rules); the site
 * keeps the record so scoring happens in one place and survives a restart.
 *
 * Each player has one answer per run. A second answer is turned away, unless `replace` is set:
 * interactive events (such as a player banking points) update the same answer as they play.
 */

interface Body {
  user: unknown;
  answer?: string;
  correct?: boolean;
  /** Points earned, for events scored in 'points' mode. */
  points?: number;
  /** Overwrite this player's earlier answer instead of turning the new one away. */
  replace?: boolean;
}

const MAX_ANSWER_LENGTH = 500;

/** Keeps points to whole numbers within a sane range, so a buggy event can't award millions. */
function cleanPoints(points: unknown) {
  if (points === undefined || points === null) return null;

  const n = Math.round(Number(points));
  if (!Number.isFinite(n)) return null;

  return Math.max(-100_000, Math.min(100_000, n));
}

export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const run = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, id) });
  if (!run) throw createError({ statusCode: 404, message: 'Run not found' });
  if (run.status !== 'open') return { accepted: false, reason: 'closed' as const };

  const body = await readBody<Body>(event);
  const user = await ensureDiscordUser(db, readDiscordUser(body.user));

  const member = await membership(db, run.competitionId, user.id);
  if (!member) return { accepted: false, reason: 'no-team' as const };

  const values = {
    runId: id,
    userId: user.id,
    teamId: member.teamId,
    answer: String(body.answer ?? '').slice(0, MAX_ANSWER_LENGTH),
    correct: !!body.correct,
    points: cleanPoints(body.points),
  };

  const insert = db.insert(schema.eventAnswers).values(values);

  // The (run, user) primary key decides between keeping the first answer and replacing it.
  const saved = body.replace
    ? await insert
      .onConflictDoUpdate({
        target: [schema.eventAnswers.runId, schema.eventAnswers.userId],
        set: { answer: values.answer, correct: values.correct, points: values.points },
      })
      .returning()
    : await insert.onConflictDoNothing().returning();

  if (!saved.length) return { accepted: false, reason: 'already-answered' as const };

  const [count] = await db.select({ n: sql<number>`count(*)` })
    .from(schema.eventAnswers)
    .where(eq(schema.eventAnswers.runId, id));

  return {
    accepted: true,
    reason: null,
    teamId: member.teamId,
    answered: Number(count?.n ?? 0),
  };
});
