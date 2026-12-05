import { desc, eq } from 'drizzle-orm';

/** A server's raids, plus its recent raid runs. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  const raids = await db.select({
    id: schema.raidContent.id,
    name: schema.raidContent.name,
    description: schema.raidContent.description,
    updatedAt: schema.raidContent.updatedAt,
  })
    .from(schema.raidContent)
    .where(eq(schema.raidContent.guildId, guildId))
    .orderBy(desc(schema.raidContent.updatedAt));

  const runs = await db.select({
    id: schema.raids.id,
    contentId: schema.raids.contentId,
    status: schema.raids.status,
    createdAt: schema.raids.createdAt,
    finishedAt: schema.raids.finishedAt,
    results: schema.raids.results,
  })
    .from(schema.raids)
    .where(eq(schema.raids.guildId, guildId))
    .orderBy(desc(schema.raids.id))
    .limit(10);

  const competition = await activeCompetition(db, guildId);

  return { raids, runs, hasCompetition: !!competition };
});
