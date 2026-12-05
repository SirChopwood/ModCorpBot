import { desc, eq } from 'drizzle-orm';

/** Recent actions, so the page can show whether the bot picked them up. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, TEAMS_MANAGE);

  return useDB(event)
    .select()
    .from(schema.botActions)
    .where(eq(schema.botActions.guildId, guildId))
    .orderBy(desc(schema.botActions.id))
    .limit(10);
});
