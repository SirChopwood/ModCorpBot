/** Creates an item. */
export default defineEventHandler(async (event) => {
  const { db, user, guildId } = await requireProfileManager(event);
  const { table } = collectableTable('items');
  const values = cleanCollectable('items', await readBody(event), false);

  const [row] = await db.insert(table)
    .values(values as typeof table.$inferInsert)
    .returning();
  await audit(db, user.id, 'items.create', guildId, { id: row!.id, name: row!.name });

  return row;
});
