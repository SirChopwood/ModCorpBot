import { eq } from 'drizzle-orm';

/** The longest a message can be set to show for: one day. 0 means until cleared. */
const MAX_SECONDS = 86_400;

/**
 * Puts a message on the server's raid overlays. Not while a raid is running: the raid owns the
 * overlay then, and would replace the message at its next step.
 */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);
  const body = asRecord(await readBody(event));

  const title = String(body.title ?? '').trim().slice(0, 100);
  const subtitle = String(body.subtitle ?? '').trim().slice(0, 200);
  if (!title && !subtitle) throw createError({ statusCode: 400, message: 'Write a title or a subtitle' });

  // Overlay links follow a competition, so the message goes to the active one's raid overlays.
  const competition = await activeCompetition(db, guildId);
  if (!competition) throw createError({ statusCode: 400, message: 'Overlays follow the active competition, so start one first' });

  const raid = await latestRaid(db, competition.id);
  if (raid?.status === 'running') throw createError({ statusCode: 409, message: 'A raid is running. Try again once it ends.' });

  // How long to show it. 0 or missing: until cleared.
  const seconds = Math.min(MAX_SECONDS, Math.max(0, Math.round(Number(body.seconds) || 0)));
  const hideAt = seconds ? Date.now() + seconds * 1000 : null;

  const values = { guildId, title, subtitle, hideAt, updatedAt: new Date() };

  await db.insert(schema.overlayBanners)
    .values(values)
    .onConflictDoUpdate({ target: schema.overlayBanners.guildId, set: values });

  await publishRaidOverlay(event, competition.id, bannerOverlay(values));
  await audit(db, user.id, 'overlay.message', guildId, { title, seconds });

  return db.query.overlayBanners.findFirst({ where: eq(schema.overlayBanners.guildId, guildId) });
});
