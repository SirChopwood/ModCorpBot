import { eq } from 'drizzle-orm';

/** Removes a raid class. Raids already running keep their own copy of it. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);

  const existing = await requireRaidClass(db, getRouterParam(event, 'id'));
  const user = await requirePermission(event, existing.guildId, RAIDS_MANAGE);

  await db.delete(schema.raidClasses).where(eq(schema.raidClasses.id, existing.id));
  await audit(db, user.id, 'raid.class.delete', existing.guildId, { id: existing.id, name: existing.name });

  return { ok: true };
});
