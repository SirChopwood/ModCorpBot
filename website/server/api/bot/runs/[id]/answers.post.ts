import { eq, sql } from 'drizzle-orm';

/**
 * Stores one answer. The bot checks correctness (it knows the type's rules); the site keeps
 * the record so scoring happens in one place and survives a restart. One answer per player.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const run = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, id) });
  if (!run) throw createError({ statusCode: 404, message: 'Run not found' });
  if (run.status !== 'open') return { accepted: false, reason: 'closed' as const };

  const body = await readBody<{ user: unknown; answer: string; correct: boolean }>(event);
  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const member = await membership(db, run.competitionId, user.id);
  if (!member) return { accepted: false, reason: 'no-team' as const };

  // The (run, user) primary key makes a second answer a no-op.
  const inserted = await db.insert(schema.eventAnswers)
    .values({
      runId: id,
      userId: user.id,
      teamId: member.teamId,
      answer: String(body.answer ?? '').slice(0, 500),
      correct: !!body.correct,
    })
    .onConflictDoNothing()
    .returning();
  if (!inserted.length) return { accepted: false, reason: 'already-answered' as const };

  const [count] = await db.select({ n: sql<number>`count(*)` })
    .from(schema.eventAnswers)
    .where(eq(schema.eventAnswers.runId, id));

  return { accepted: true, reason: null, teamId: member.teamId, answered: Number(count?.n ?? 0) };
});
