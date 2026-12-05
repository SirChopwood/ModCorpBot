/** Queue work for the bot and bump the revision so it notices within seconds. */
export async function queueBotAction(
  db: DB,
  guildId: string,
  type: string,
  payload: Record<string, unknown>,
  createdBy: string | null,
) {
  const [action] = await db.insert(schema.botActions)
    .values({ guildId, type, payload, createdBy })
    .returning();

  await bumpRevision(db);

  return action!;
}
