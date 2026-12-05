import { eq } from 'drizzle-orm';

/** Takes the on-screen message off the server's raid overlays. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  await db.delete(schema.overlayBanners).where(eq(schema.overlayBanners.guildId, guildId));

  // Only hide the overlays if no raid is using them.
  const competition = await activeCompetition(db, guildId);
  const raid = competition ? await latestRaid(db, competition.id) : null;
  const raidRunning = raid?.status === 'running';

  if (competition && !raidRunning) await publishRaidOverlay(event, competition.id, null);

  await audit(db, user.id, 'overlay.message.clear', guildId, {});

  return { ok: true };
});
