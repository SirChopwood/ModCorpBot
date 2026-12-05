/** For command autocomplete. */
export default defineEventHandler(async (event) => {
  requireBot(event);

  return useDB(event)
    .select({ id: schema.achievements.id, name: schema.achievements.name })
    .from(schema.achievements)
    .orderBy(schema.achievements.name);
});
