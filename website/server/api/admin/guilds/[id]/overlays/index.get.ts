import { desc, eq } from 'drizzle-orm';

/** Overlay links for one server, the overlay types to choose from, and the active competition. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, OVERLAYS_MANAGE);
  const db = useDB(event);

  const links = await db.select()
    .from(schema.overlayLinks)
    .where(eq(schema.overlayLinks.guildId, guildId))
    .orderBy(desc(schema.overlayLinks.id));

  return {
    types: Object.entries(OVERLAY_TYPES).map(([name, t]) => ({ name, ...t })),
    competition: (await activeCompetition(db, guildId)) ?? null,
    links: links.map((l) => ({ ...l, url: overlayUrl(event, l) })),
  };
});
