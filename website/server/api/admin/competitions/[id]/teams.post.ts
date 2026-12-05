/** Adds a team to a competition. */
export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'));
  const { db, competition, user } = await requireCompetition(event, id);
  const input = await readBody<TeamInput>(event);

  const team = await addTeam(db, id, input);
  await audit(db, user.id, 'team.create', competition.guildId, { competitionId: id, team: team.name });
  await publishScores(event, db, id);

  return team;
});
