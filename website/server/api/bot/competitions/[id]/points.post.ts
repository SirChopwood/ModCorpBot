import { eq } from 'drizzle-orm';

interface PointsBody {
  teamId?: number;
  user?: unknown;
  amount: number;
  reason?: string;
  by?: string;
  at?: number;
}

/** Manual awards and deductions from /points. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const competition = await getCompetition(db, id);
  const body = await readBody<PointsBody>(event);

  const amount = Number(body.amount);
  if (!Number.isInteger(amount) || amount === 0) {
    throw createError({ statusCode: 400, message: 'Amount must be a whole number other than 0' });
  }

  let createdAt: Date | undefined;
  if (body.at !== undefined && body.at !== null) {
    createdAt = new Date(Number(body.at));
    if (Number.isNaN(createdAt.getTime())) throw createError({ statusCode: 400, message: 'That date is not valid' });
    // A minute of slack for clock drift between the bot and the site.
    if (createdAt.getTime() > Date.now() + 60_000) {
      throw createError({ statusCode: 400, message: 'The date cannot be in the future' });
    }
  }

  let teamId = body.teamId ? Number(body.teamId) : undefined;
  let userId: string | null = null;
  if (body.user) {
    const user = await ensureDiscordUser(db, readDiscordUser(body.user));
    const member = await membership(db, id, user.id);
    if (!member) throw createError({ statusCode: 400, message: 'That player is not on a team' });

    userId = user.id;
    teamId = member.teamId;
  }
  if (!teamId) throw createError({ statusCode: 400, message: 'Give a team or a player' });

  const team = await db.query.teams.findFirst({ where: eq(schema.teams.id, teamId) });
  if (!team || team.competitionId !== id) {
    throw createError({ statusCode: 400, message: 'That team is not in this competition' });
  }

  const defaultReason = amount > 0 ? 'Awarded by staff' : 'Deducted by staff';
  const reason = body.reason?.trim() || defaultReason;
  const givenBy = body.by ?? null;

  await awardPoints(event, db, id, [{ teamId, userId, amount, reason, source: 'admin', givenBy, createdAt }]);
  await audit(db, body.by ?? 'bot', 'points.give', competition.guildId, {
    competitionId: id, teamId, userId, amount, reason,
    ...(createdAt ? { backdatedTo: createdAt.toISOString() } : {}),
  });

  const standings = await teamStandings(event, db, id);
  return { team: standings.find((t) => t.id === teamId) };
});
