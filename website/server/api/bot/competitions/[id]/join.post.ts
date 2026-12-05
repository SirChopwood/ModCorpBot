/** Puts a player on the smallest team. Returns their team, so the bot can grant its role. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);

  const competition = await getCompetition(db, id);
  if (competition.status !== 'active') throw createError({ statusCode: 400, message: 'This competition has ended' });

  const body = await readBody(event);
  const user = await ensureDiscordUser(db, readDiscordUser(body.user));

  // Players already on a team skip the signups check.
  const existing = await membership(db, id, user.id);
  if (!existing && !competition.signupsOpen) throw createError({ statusCode: 400, message: 'Signups are closed' });

  const result = await joinBalanced(db, id, user.id);
  const standings = await teamStandings(event, db, id);
  const team = standings.find((t) => t.id === result.teamId)!;
  if (!result.alreadyMember) await publishScores(event, db, id);

  return { team, alreadyMember: result.alreadyMember };
});
