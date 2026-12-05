/** Adds a raid class, up to the 25 the bot's class picker can show. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, RAIDS_MANAGE);
  const db = useDB(event);

  const values = cleanClass(await readBody(event), guildId);

  // Counting through guildClasses also adds the defaults first, if the server has never had classes.
  const classes = await guildClasses(db, guildId);
  if (classes.length >= MAX_CLASSES) {
    throw createError({ statusCode: 400, message: `A server can have at most ${MAX_CLASSES} classes` });
  }

  const [row] = await db.insert(schema.raidClasses).values({ guildId, ...values }).returning();
  await audit(db, user.id, 'raid.class.create', guildId, { id: row!.id, name: row!.name });

  return row;
});
