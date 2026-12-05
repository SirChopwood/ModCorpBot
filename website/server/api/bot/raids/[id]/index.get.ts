/** A raid run with its snapshot and saved progress, so the bot can resume it after a restart. */
export default defineEventHandler(async (event) => {
  requireBot(event);

  return requireRaid(useDB(event), getRouterParam(event, 'id'));
});
