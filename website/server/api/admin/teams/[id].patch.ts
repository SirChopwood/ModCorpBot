/** Edits a team: its name, colour, role, channel or art. */
export default defineEventHandler(async (event) => {
  const teamId = Number(getRouterParam(event, 'id'));
  const { db, team, competition, user } = await requireTeam(event, teamId);
  const input = await readBody<TeamInput>(event);

  const updated = await updateTeam(db, team.id, input);
  await audit(db, user.id, 'team.update', competition.guildId, { teamId: team.id, ...input });
  await publishScores(event, db, competition.id);

  return updated;
});
