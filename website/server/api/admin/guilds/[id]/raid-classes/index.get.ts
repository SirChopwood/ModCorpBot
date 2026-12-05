/** A server's raid classes. The seven defaults are created the first time this is opened. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, RAIDS_MANAGE);

  const classes = await guildClasses(useDB(event), guildId);

  return classes.map((c) => ({ ...c, imageUrl: classImageUrl(event, c.image) }));
});
