/** For command autocomplete. */
export default defineEventHandler(async (event) => {
  requireBot(event);

  return useDB(event)
    .select({ id: schema.items.id, name: schema.items.name, rarity: schema.items.rarity })
    .from(schema.items)
    .orderBy(schema.items.name);
});
