/** Moves a player to another team (or adds them to one). Their past points stay with the old team. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const competition = await getCompetition(db, id);
  const body = await readBody<{ user: unknown; teamId: number; by?: string }>(event);

  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const result = await moveMember(db, id, user.id, Number(body.teamId));
  await audit(db, body.by ?? 'bot', 'team.move', competition.guildId, { competitionId: id, user: user.id, ...result });

  const teams = await teamStandings(event, db, id);
  await publishScores(event, db, id);

  return {
    team: teams.find((t) => t.id === result.teamId),
    previous: teams.find((t) => t.id === result.previousTeamId) ?? null,
  };
});
