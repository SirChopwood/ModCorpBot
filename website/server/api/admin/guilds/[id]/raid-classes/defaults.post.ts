/** Replaces the server's classes with the seven defaults from the v1 raid bot. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  const classes = await restoreDefaultClasses(db, guildId);
  await audit(db, user.id, 'raid.class.restore', guildId, { count: classes.length });

  return classes.map((c) => ({ ...c, imageUrl: classImageUrl(event, c.image) }));
});
