/** One particular question or word, chosen with "Run now" on the website. 404 if it's gone or belongs elsewhere. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const contentId = Number(getRouterParam(event, 'contentId'));

  const content = Number.isInteger(contentId) ? await claimContent(useDB(event), guildId, contentId) : null;
  if (!content) throw createError({ statusCode: 404, message: 'That entry no longer exists.' });

  return content;
});
