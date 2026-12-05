interface RunBody {
  type: string;
  contentId?: number | null;
  opensAt?: number | null;
  closesAt?: number | null;
  state?: Record<string, unknown>;
}

/** Records a new event run before the bot posts it, so a restart can pick it back up. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const competition = await getCompetition(db, id);
  if (competition.status !== 'active') throw createError({ statusCode: 400, message: 'This competition has ended' });

  const body = await readBody<RunBody>(event);
  if (!body.type) throw createError({ statusCode: 400, message: 'Missing event type' });

  const [run] = await db.insert(schema.eventRuns)
    .values({
      competitionId: id,
      type: body.type,
      contentId: body.contentId ?? null,
      opensAt: body.opensAt ? new Date(body.opensAt) : null,
      closesAt: body.closesAt ? new Date(body.closesAt) : null,
      state: body.state ?? {},
    })
    .returning();

  return run;
});
