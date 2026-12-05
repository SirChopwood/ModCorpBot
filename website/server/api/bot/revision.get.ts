// The bot polls this every few seconds and reloads /bootstrap when the number changes.
export default defineEventHandler(async (event) => {
  requireBot(event);
  return { revision: await getRevision(useDB(event)) };
});
