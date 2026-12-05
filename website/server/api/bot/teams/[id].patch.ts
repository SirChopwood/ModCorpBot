/** Edits a team from Discord. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const teamId = Number(getRouterParam(event, 'id'));
  const input = await readBody<TeamInput>(event);

  const team = await updateTeam(db, teamId, input);
  await publishScores(event, db, team.competitionId);

  return team;
});
