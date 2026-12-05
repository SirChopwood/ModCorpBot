/** Teams admin page data: the active competition, its teams and stats, and the event types the bot offers. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, TEAMS_MANAGE);
  const db = useDB(event);

  const competition = await activeCompetition(db, guildId);
  const teams = competition ? await teamStandings(event, db, competition.id) : [];
  const players = competition ? await topContributors(db, competition.id, 10) : [];

  return {
    competition: competition ?? null,
    teams,
    players,
    eventTypes: await eventTypes(db),
    canContent: await hasPermission(event, user, guildId, TEAMS_CONTENT),
  };
});
