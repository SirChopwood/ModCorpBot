/** The next question, word or prompt for an event type. 404 when the server has none of that type. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const type = getRouterParam(event, 'type')!;

  const content = await nextContent(useDB(event), guildId, type);
  if (!content) {
    throw createError({ statusCode: 404, message: 'No content for this event type yet. Add some on the website.' });
  }

  return content;
});
