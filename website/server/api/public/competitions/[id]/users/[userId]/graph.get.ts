/** A user's points over time beside their team's average per member. Null when they have no team. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const competitionId = Number(getRouterParam(event, 'id'));
  const userId = getRouterParam(event, 'userId')!;

  return userVsTeamGraph(db, competitionId, userId);
});
