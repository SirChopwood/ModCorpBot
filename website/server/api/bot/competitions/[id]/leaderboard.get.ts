/** Team standings and the top players, for the bot's leaderboard. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const competition = await getCompetition(db, id);
  const teams = await teamStandings(event, db, id);
  const players = await topContributors(db, id, 10);

  return { competition, teams, players };
});
