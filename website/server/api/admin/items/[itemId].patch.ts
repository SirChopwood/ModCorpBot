/** Edits an item. */
export default defineEventHandler(async (event) => {
  const { db, user, guildId } = await requireProfileManager(event);
  const { table } = collectableTable('items');
  const id = Number(getRouterParam(event, 'itemId'));
  const set = cleanCollectable('items', await readBody(event), true);
  requireChanges(set);

  const [row] = await db.update(table)
    .set(set)
    .where(eq(table.id, id))
    .returning();
  if (!row) throw createError({ statusCode: 404, message: 'Not found' });

  await audit(db, user.id, 'items.update', guildId, { id, ...set });

  return row;
});
