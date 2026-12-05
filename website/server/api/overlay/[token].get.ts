/** Data an overlay needs to draw itself, plus the live topic to subscribe to. No login: the token is the key. */
export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const link = await overlayByToken(db, getRouterParam(event, 'token')!);
  const base = { type: link.type, options: link.options, label: link.label };

  if (!link.competitionId) {
    return { ...base, topic: null, competition: null, teams: [], graph: null };
  }

  const competition = await getCompetition(db, link.competitionId);
  const standings = await teamStandings(event, db, competition.id);
  const graphMinutes = Number(link.options.minutes) || 15;

  return {
    ...base,
    topic: topics.competition(competition.id),
    competition: { id: competition.id, name: competition.name, status: competition.status },
    teams: standings.map(publicTeam),
    graph: link.type === 'graph' ? await pointsGraph(db, competition.id, graphMinutes) : null,
  };
});
