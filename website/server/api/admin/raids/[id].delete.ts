import { eq } from 'drizzle-orm';

/** Deletes a raid. Past runs keep their own copy, so their records stay intact. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);

  const existing = await requireRaidContent(db, getRouterParam(event, 'id'));
  const user = await requirePermission(event, existing.guildId, RAIDS_MANAGE);

  await db.delete(schema.raidContent).where(eq(schema.raidContent.id, existing.id));
  await audit(db, user.id, 'raid.delete', existing.guildId, { id: existing.id, name: existing.name });

  return { ok: true };
});
