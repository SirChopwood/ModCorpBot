import { and, desc, eq, inArray, sql } from 'drizzle-orm';

/** A server's event content, newest first, with how often each item was used and how often players got it right. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, TEAMS_CONTENT);
  const db = useDB(event);
  const type = getQuery(event).type as string | undefined;

  const where = type
    ? and(eq(schema.eventContent.guildId, guildId), eq(schema.eventContent.type, type))
    : eq(schema.eventContent.guildId, guildId);

  const content = await db.select()
    .from(schema.eventContent)
    .where(where)
    .orderBy(desc(schema.eventContent.id))
    .limit(500);

  return {
    eventTypes: await eventTypes(db),
    content: await withUsage(db, guildId, type, content),
  };
});

type ContentRow = typeof schema.eventContent.$inferSelect;

async function withUsage(db: DB, guildId: string, type: string | undefined, content: ContentRow[]) {
  if (!content.length) return [];

  // Filter by a subquery rather than listing ids: D1 allows only 100 bound parameters.
  const contentIds = db.select({ id: schema.eventContent.id })
    .from(schema.eventContent)
    .where(type
      ? and(eq(schema.eventContent.guildId, guildId), eq(schema.eventContent.type, type))
      : eq(schema.eventContent.guildId, guildId));

  const usage = await db.select({
    contentId: schema.eventRuns.contentId,
    uses: sql<number>`count(distinct ${schema.eventRuns.id})`,
    answered: sql<number>`count(${schema.eventAnswers.runId})`,
    correct: sql<number>`coalesce(sum(${schema.eventAnswers.correct}), 0)`,
  })
    .from(schema.eventRuns)
    .leftJoin(schema.eventAnswers, eq(schema.eventAnswers.runId, schema.eventRuns.id))
    .where(and(eq(schema.eventRuns.status, 'finished'), inArray(schema.eventRuns.contentId, contentIds)))
    .groupBy(schema.eventRuns.contentId);

  const byId = new Map(usage.map((u) => [u.contentId, u]));

  return content.map((row) => {
    const u = byId.get(row.id);
    const answered = Number(u?.answered ?? 0);
    const correct = Number(u?.correct ?? 0);
    return {
      ...row,
      uses: Number(u?.uses ?? 0),
      answered,
      successRate: answered ? Math.round((correct / answered) * 100) : null,
    };
  });
}
