/** Adds a team to a competition. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const competition = await getCompetition(db, id);
  const input = await readBody<TeamInput>(event);

  const team = await addTeam(db, id, input);
  await audit(db, 'bot', 'team.create', competition.guildId, { competitionId: id, team: team.name });
  await publishScores(event, db, id);

  return team;
});
