/** The server's active competition with its teams and scores, or null. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const guildId = getRouterParam(event, 'id')!;

  const competition = await activeCompetition(db, guildId);
  if (!competition) return { competition: null, teams: [] };

  return { competition, teams: await teamStandings(event, db, competition.id) };
});
