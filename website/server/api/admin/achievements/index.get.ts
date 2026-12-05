/** Every achievement, sorted by name, with its icon URL. */
export default defineEventHandler(async (event) => {
  const { db } = await requireProfileManager(event);
  const { table } = collectableTable('achievements');

  const rows = await db.select().from(table).orderBy(table.name);
  return rows.map((r) => withIconUrl(event, r));
});
