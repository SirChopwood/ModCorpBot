/** The on-screen message showing on the server's raid overlays, if any, and whether a raid is running. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  const competition = await activeCompetition(db, guildId);
  const raid = competition ? await latestRaid(db, competition.id) : null;

  return {
    message: await activeBanner(db, guildId),
    raidRunning: raid?.status === 'running',
    hasCompetition: !!competition,
  };
});
