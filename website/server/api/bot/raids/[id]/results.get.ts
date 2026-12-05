/** A resolved round's results, for a player's "My result" button. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);

  const raid = await requireRaid(db, getRouterParam(event, 'id'));
  const { encounter, round } = readRoundKey(getQuery(event));

  return roundResults(db, raid.id, encounter, round);
});
