import { and, desc, eq } from 'drizzle-orm';

/** When the last scheduled event started, so the scheduler keeps its rhythm across restarts. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const guildId = getRouterParam(event, 'id')!;

  const competition = await activeCompetition(db, guildId);
  if (!competition) return { startedAt: null };

  const run = await db.query.eventRuns.findFirst({
    where: and(eq(schema.eventRuns.competitionId, competition.id)),
    orderBy: desc(schema.eventRuns.startedAt),
  });

  return { startedAt: run?.startedAt?.getTime() ?? null };
});
