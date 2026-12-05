/** Public competition page: standings, top players, quick stats and the graph. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const id = Number(getRouterParam(event, 'id'));
  const competition = await getCompetition(db, id);

  const [standings, players, stats, graph] = await Promise.all([
    teamStandings(event, db, id),
    topContributors(db, id, 10),
    quickStats(db, id),
    pointsGraph(db, id),
  ]);

  return {
    competition: {
      id: competition.id,
      name: competition.name,
      status: competition.status,
      startsAt: competition.startsAt,
      endsAt: competition.endsAt,
    },
    topic: topics.competition(id),
    teams: standings.map(publicTeam),
    players,
    stats,
    graph,
  };
});
