import { eq } from 'drizzle-orm';

/** Only empty teams can be removed, so no one loses their place or points by accident. */
export default defineEventHandler(async (event) => {
  const teamId = Number(getRouterParam(event, 'id'));
  const { db, team, competition, user } = await requireTeam(event, teamId);

  const standings = await teamStandings(event, db, competition.id);
  const standing = standings.find((t) => t.id === team.id);
  if (standing && (standing.members > 0 || standing.points !== 0)) {
    throw createError({ statusCode: 400, message: 'Only a team with no members and no points can be removed' });
  }

  await db.delete(schema.teams).where(eq(schema.teams.id, team.id));
  await audit(db, user.id, 'team.delete', competition.guildId, { teamId: team.id, name: team.name });
  await publishScores(event, db, competition.id);

  return { ok: true };
});
