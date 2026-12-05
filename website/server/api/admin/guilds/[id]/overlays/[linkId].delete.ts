import { and, eq } from 'drizzle-orm';

/** Revokes a link. Overlays using it stop updating on their next reconnect. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, OVERLAYS_MANAGE);
  const db = useDB(event);
  const id = Number(getRouterParam(event, 'linkId'));

  await db.update(schema.overlayLinks)
    .set({ revoked: true })
    .where(and(eq(schema.overlayLinks.id, id), eq(schema.overlayLinks.guildId, guildId)));
  await audit(db, user.id, 'overlay.revoke', guildId, { id });

  return { ok: true };
});
