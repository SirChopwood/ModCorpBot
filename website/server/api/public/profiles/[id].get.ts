import { eq, or } from 'drizzle-orm';

/** Public profile by site user id or Discord id. Profiles hold nothing sensitive. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const id = getRouterParam(event, 'id')!;
  const guildId = getQuery(event).guild as string | undefined;

  const user = await db.query.users.findFirst({ where: or(eq(schema.users.id, id), eq(schema.users.discordId, id)) });
  if (!user) throw createError({ statusCode: 404, message: 'No profile found' });

  return buildProfile(event, db, user, guildId);
});
