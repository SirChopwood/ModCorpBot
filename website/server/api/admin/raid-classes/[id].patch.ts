import { eq } from 'drizzle-orm';

/**
 * Edits a raid class. Fields left out keep their current values.
 * Raids already running keep the class as it was when they started.
 */
export default defineEventHandler(async (event) => {
  const db = useDB(event);

  const existing = await requireRaidClass(db, getRouterParam(event, 'id'));
  const user = await requirePermission(event, existing.guildId, RAIDS_MANAGE);

  const changes = asRecord(await readBody(event));
  const values = cleanClass({ ...existing, ...changes }, existing.guildId);

  const [row] = await db.update(schema.raidClasses)
    .set(values)
    .where(eq(schema.raidClasses.id, existing.id))
    .returning();

  await audit(db, user.id, 'raid.class.update', existing.guildId, { id: existing.id });

  return row;
});
