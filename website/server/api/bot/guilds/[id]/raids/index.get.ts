import { asc, eq } from 'drizzle-orm';

/** A server's raids, for the bot's /raid start autocomplete. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const db = useDB(event);

  return db.select({ id: schema.raidContent.id, name: schema.raidContent.name })
    .from(schema.raidContent)
    .where(eq(schema.raidContent.guildId, guildId))
    .orderBy(asc(schema.raidContent.name));
});
