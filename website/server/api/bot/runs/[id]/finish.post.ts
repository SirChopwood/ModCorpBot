import { eq } from 'drizzle-orm';
import type { H3Event } from 'h3';
import { SCORING_MODES, type ScoringMode } from '../../../../database/schema';
import type { Award } from '../../../../utils/teams';

/**
 * Closes a run, scores it on the server and returns the results for the bot to announce.
 * Safe to retry: a run that already finished returns its saved results without scoring again.
 */

interface Body {
  reward?: number;
  mode?: ScoringMode;
}

/** How many of the top scorers the results include. */
const TOP_SCORERS = 10;

export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const body = await readBody<Body>(event);

  const existing = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, id) });
  if (!existing) throw createError({ statusCode: 404, message: 'Run not found' });
  if (existing.status === 'cancelled') throw createError({ statusCode: 400, message: 'This event was cancelled' });

  // A retry after a lost response gets the saved results again.
  if (existing.status === 'finished') {
    return finishedResponse(event, db, existing, existing.results);
  }

  const reward = Math.max(0, Math.round(Number(body.reward ?? 10)));
  const mode = body.mode && SCORING_MODES.includes(body.mode) ? body.mode : 'share';
  const { run, awards, answered, correct } = await scoreRun(db, id, reward, mode);

  // Mark finished first, so a retried request cannot award points twice.
  const claimed = await db.update(schema.eventRuns)
    .set({ status: 'finished', finishedAt: new Date() })
    .where(eq(schema.eventRuns.id, id))
    .returning();
  if (!claimed.length) throw createError({ statusCode: 409, message: 'Run changed while finishing' });

  await awardPoints(event, db, run.competitionId, awards);
  await recordParticipation(db, id);

  const results = {
    answered,
    correct,
    reward,
    byTeam: totalsByTeam(awards),
    winners: await topScorers(db, awards),
  };

  await db.update(schema.eventRuns)
    .set({ results })
    .where(eq(schema.eventRuns.id, id));

  return finishedResponse(event, db, { ...run, status: 'finished' as const }, results);
});

async function finishedResponse<R extends { competitionId: number }>(event: H3Event, db: DB, run: R, results: unknown) {
  const teams = await teamStandings(event, db, run.competitionId);
  return { run, results, teams };
}

/** Everyone who answered counts as having played, for their profile. */
async function recordParticipation(db: DB, runId: number) {
  const players = await db.select({ userId: schema.eventAnswers.userId })
    .from(schema.eventAnswers)
    .where(eq(schema.eventAnswers.runId, runId));

  const rows = players.map((p) => ({ userId: p.userId, kind: 'event', refId: String(runId) }));
  await insertMany(db, schema.participation, rows);
}

/** Points earned per team ID. */
function totalsByTeam(awards: Award[]) {
  const totals: Record<string, number> = {};

  for (const award of awards) {
    totals[award.teamId] = (totals[award.teamId] ?? 0) + award.amount;
  }

  return totals;
}

/** The highest awards first, with each player's name, for the results message. */
async function topScorers(db: DB, awards: Award[]) {
  const top = [...awards]
    .sort((a, b) => b.amount - a.amount)
    .slice(0, TOP_SCORERS);

  return Promise.all(top.map(async (award) => {
    const user = award.userId
      ? await db.query.users.findFirst({ where: eq(schema.users.id, award.userId) })
      : null;

    return {
      discordId: user?.discordId ?? null,
      displayName: user?.displayName ?? 'Unknown',
      teamId: award.teamId,
      amount: award.amount,
    };
  }));
}
