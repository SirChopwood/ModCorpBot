import { and, eq } from 'drizzle-orm';

/**
 * Saves the bot's progress and the overlay state, or cancels the raid without scoring it.
 * 400 if the raid is not running; 409 if it finished or was cancelled while this request ran.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = asRecord(await readBody(event));

  const raid = await requireRaid(db, getRouterParam(event, 'id'));
  if (raid.status !== 'running') throw createError({ statusCode: 400, message: 'This raid is no longer running' });

  const cancel = body.cancel === true;
  const set: Partial<typeof schema.raids.$inferInsert> = {};

  const state = body.state;
  if (state !== undefined) {
    if (!isRecord(state)) throw createError({ statusCode: 400, message: 'State must be an object' });
    set.state = state;
  }

  if (body.overlay !== undefined) set.overlay = cleanOverlay(body.overlay);

  if (cancel) {
    set.status = 'cancelled';
    set.finishedAt = new Date();
  }

  requireChanges(set);

  // Only a raid that is still running changes, so a cancel cannot undo a finish that won the race.
  const [updated] = await db.update(schema.raids)
    .set(set)
    .where(and(eq(schema.raids.id, raid.id), eq(schema.raids.status, 'running')))
    .returning();

  if (!updated) throw createError({ statusCode: 409, message: 'This raid ended while saving' });

  if (cancel) {
    await db.update(schema.eventRuns)
      .set({ status: 'cancelled', finishedAt: new Date() })
      .where(eq(schema.eventRuns.id, raid.eventRunId));

    // A cancelled raid's overlay says so for a few seconds, then hides itself.
    await publishRaidOverlay(event, raid.competitionId, farewellOverlay(raid.snapshot.name, 'Raid Cancelled'));
  } else if (set.overlay !== undefined) {
    await publishRaidOverlay(event, raid.competitionId, set.overlay);
  }

  return updated;
});
