/** Deleting also removes it from everyone who had it. */
export default defineEventHandler(async (event) => {
  const { db, user, guildId } = await requireProfileManager(event);
  const { table, owned, ownedKey } = collectableTable('items');
  const id = Number(getRouterParam(event, 'itemId'));

  await db.delete(owned).where(eq(ownedKey, id));
  await db.delete(table).where(eq(table.id, id));
  await audit(db, user.id, 'items.delete', guildId, { id });

  return { ok: true };
});
