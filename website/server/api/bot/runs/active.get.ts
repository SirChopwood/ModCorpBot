import { eq, inArray } from 'drizzle-orm';

/** Runs that were in progress, so the bot can resume them after a restart. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);

  return db
    .select({ run: schema.eventRuns, guildId: schema.competitions.guildId })
    .from(schema.eventRuns)
    .innerJoin(schema.competitions, eq(schema.competitions.id, schema.eventRuns.competitionId))
    .where(inArray(schema.eventRuns.status, ['announced', 'open', 'closed']));
});
