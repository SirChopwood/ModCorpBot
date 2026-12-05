interface NewContent {
  type: string;
  data: Record<string, unknown>;
  reward?: number;
  credit?: string;
}

/** Adds one piece of content (a question, word or prompt) for an event type. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, TEAMS_CONTENT);
  const db = useDB(event);
  const body = await readBody<NewContent>(event);

  const type = (await eventTypes(db)).find((t) => t.name === body.type);
  if (!type) throw createError({ statusCode: 400, message: 'Unknown event type' });

  const [row] = await db.insert(schema.eventContent)
    .values({
      guildId,
      type: type.name,
      data: cleanContent(type, body.data ?? {}),
      reward: cleanReward(body.reward),
      credit: cleanCredit(body.credit),
      author: user.id,
    })
    .returning();

  return row;
});
