/**
 * Puts a player on the team whose Discord role they hold, if they are not on a team yet.
 * The bot calls this the first time a role holder interacts with it, so players given a team
 * role by hand (before the bot tracked them) are added without signing up. Players already
 * on a team are left where they are.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const competition = await getCompetition(db, id);
  if (competition.status !== 'active') throw createError({ statusCode: 400, message: 'This competition has ended' });

  const body = await readBody<{ user: unknown; teamId: number }>(event);
  const user = await ensureDiscordUser(db, readDiscordUser(body.user));

  const existing = await membership(db, id, user.id);
  if (existing) return { joined: false, teamId: existing.teamId };

  // Throws for a team outside this competition.
  const result = await moveMember(db, id, user.id, Number(body.teamId));
  await audit(db, 'bot', 'team.role-join', competition.guildId, { competitionId: id, user: user.id, teamId: result.teamId });
  await publishScores(event, db, id);

  return { joined: true, teamId: result.teamId };
});
