/** Creates an achievement. */
export default defineEventHandler(async (event) => {
  const { db, user, guildId } = await requireProfileManager(event);
  const { table } = collectableTable('achievements');
  const values = cleanCollectable('achievements', await readBody(event), false);

  const [row] = await db.insert(table)
    .values(values as typeof table.$inferInsert)
    .returning();
  await audit(db, user.id, 'achievements.create', guildId, { id: row!.id, name: row!.name });

  return row;
});
