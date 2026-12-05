/** One raid, for the editor. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);

  const raid = await requireRaidContent(db, getRouterParam(event, 'id'));
  await requirePermission(event, raid.guildId, RAIDS_MANAGE);

  return raid;
});
