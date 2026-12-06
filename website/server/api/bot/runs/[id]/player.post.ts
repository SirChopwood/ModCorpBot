import { eq } from 'drizzle-orm';

/**
 * The team a player is on for this run's competition, or null if they aren't on one.
 * Interactive events ask this before letting someone play, such as pulling for their team in a
 * tug of war, without recording an answer.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const run = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, id) });
  if (!run) throw createError({ statusCode: 404, message: 'Run not found' });

  const body = await readBody<{ user: unknown }>(event);
  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const member = await membership(db, run.competitionId, user.id);

  return { teamId: member?.teamId ?? null };
});
