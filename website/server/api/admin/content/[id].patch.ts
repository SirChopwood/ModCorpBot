import { eq } from 'drizzle-orm';

interface ContentPatch {
  data?: Record<string, unknown>;
  reward?: number;
  credit?: string | null;
}

/** Edits one piece of event content. Only the fields sent are changed. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const id = Number(getRouterParam(event, 'id'));

  const row = await db.query.eventContent.findFirst({ where: eq(schema.eventContent.id, id) });
  if (!row) throw createError({ statusCode: 404, message: 'Not found' });
  await requirePermission(event, row.guildId, TEAMS_CONTENT);

  const body = await readBody<ContentPatch>(event);
  const type = (await eventTypes(db)).find((t) => t.name === row.type);

  const set: Partial<typeof schema.eventContent.$inferInsert> = {};
  if (body.data) {
    if (!type) throw createError({ statusCode: 400, message: 'The bot no longer offers this event type' });
    set.data = cleanContent(type, body.data);
  }
  if (body.reward !== undefined) set.reward = cleanReward(body.reward);
  if (body.credit !== undefined) set.credit = cleanCredit(body.credit);

  requireChanges(set);

  const [updated] = await db.update(schema.eventContent)
    .set(set)
    .where(eq(schema.eventContent.id, id))
    .returning();

  return updated;
});
