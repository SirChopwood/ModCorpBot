/** Creates a raid from the editor. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  const values = cleanRaid(await readBody(event));

  const [row] = await db.insert(schema.raidContent)
    .values({ guildId, ...values, createdBy: user.id })
    .returning();

  await audit(db, user.id, 'raid.create', guildId, { id: row!.id, name: row!.name });

  return row;
});
