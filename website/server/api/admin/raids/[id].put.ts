import { eq } from 'drizzle-orm';

/** Saves the whole raid from the editor. Raids already running keep the version they started with. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);

  const existing = await requireRaidContent(db, getRouterParam(event, 'id'));
  const user = await requirePermission(event, existing.guildId, RAIDS_MANAGE);

  const values = cleanRaid(await readBody(event));

  const [row] = await db.update(schema.raidContent)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(schema.raidContent.id, existing.id))
    .returning();

  await audit(db, user.id, 'raid.update', existing.guildId, { id: existing.id });

  return row;
});
