/** The server's active competition id, for linking to its public page. */
export default defineEventHandler(async (event) => {
  const competition = await activeCompetition(useDB(event), getRouterParam(event, 'id')!);
  return { id: competition?.id ?? null };
});
