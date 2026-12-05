/** Rolls a round's checks (once: a repeat after a restart returns the same results) and returns them. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const body = asRecord(await readBody(event));
  const { encounter, round } = readRoundKey(body);

  return resolveRound(useDB(event), getRouterParam(event, 'id'), encounter, round);
});
