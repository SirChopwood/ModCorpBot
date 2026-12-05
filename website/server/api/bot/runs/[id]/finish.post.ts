import { eq } from 'drizzle-orm';

/** Closes a run, scores it on the server and returns the results for the bot to announce. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const body = await readBody<{ reward?: number; mode?: 'share' | 'first' }>(event);

  const existing = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, id) });
  if (!existing) throw createError({ statusCode: 404, message: 'Run not found' });
  if (existing.status === 'cancelled') throw createError({ statusCode: 400, message: 'This event was cancelled' });

  // A retry after a lost response gets the saved results again.
  if (existing.status === 'finished') {
    return { run: existing, results: existing.results, teams: await teamStandings(event, db, existing.competitionId) };
  }

  const reward = Math.max(0, Math.round(Number(body.reward ?? 10)));
  const mode = body.mode === 'first' ? 'first' : 'share';
  const { run, awards, answered, correct } = await scoreRun(db, id, reward, mode);

  // Mark finished first so a retried request cannot award points twice.
  const claimed = await db.update(schema.eventRuns)
    .set({ status: 'finished', finishedAt: new Date() })
    .where(eq(schema.eventRuns.id, id))
    .returning();
  if (!claimed.length) throw createError({ statusCode: 409, message: 'Run changed while finishing' });

  await awardPoints(event, db, run.competitionId, awards);

  // Everyone who answered counts as having played, for their profile.
  const players = await db.select({ userId: schema.eventAnswers.userId })
    .from(schema.eventAnswers)
    .where(eq(schema.eventAnswers.runId, id));
  await insertMany(db, schema.participation, players.map((p) => ({ userId: p.userId, kind: 'event', refId: String(id) })));

  const byTeam: Record<string, number> = {};
  for (const a of awards) byTeam[a.teamId] = (byTeam[a.teamId] ?? 0) + a.amount;

  const winners = await Promise.all(awards.slice(0, 10).map(async (a) => {
    const user = a.userId ? await db.query.users.findFirst({ where: eq(schema.users.id, a.userId) }) : null;
    return {
      discordId: user?.discordId ?? null,
      displayName: user?.displayName ?? 'Unknown',
      teamId: a.teamId,
      amount: a.amount,
    };
  }));

  const results = { answered, correct, reward, byTeam, winners };
  await db.update(schema.eventRuns).set({ results }).where(eq(schema.eventRuns.id, id));

  return { run: { ...run, status: 'finished' }, results, teams: await teamStandings(event, db, run.competitionId) };
});
