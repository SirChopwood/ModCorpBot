/** Profile for /profile. Users the site has never seen get an empty profile rather than a 404. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const guildId = getQuery(event).guild as string | undefined;
  const discordId = getRouterParam(event, 'discordId')!;

  const user = await findUserByDiscordId(db, discordId);
  if (!user) return { profile: null };

  return { profile: await buildProfile(event, db, user, guildId) };
});
