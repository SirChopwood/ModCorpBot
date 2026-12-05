export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'));
  const { db } = await requireCompetition(event, id);
  return pointsGraph(db, id);
});
