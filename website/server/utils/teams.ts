import type { H3Event } from 'h3';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

/** Public URL for an uploaded file, or null. Discord needs absolute URLs for thumbnails. */
export function uploadUrl(event: H3Event, key: string | null | undefined) {
  if (!key) return null;

  return `${getRequestURL(event).origin}/uploads/${key}`;
}

export async function activeCompetition(db: DB, guildId: string) {
  return db.query.competitions.findFirst({
    where: and(
      eq(schema.competitions.guildId, guildId),
      eq(schema.competitions.status, 'active'),
    ),
    orderBy: desc(schema.competitions.id),
  });
}

export async function getCompetition(db: DB, id: number) {
  const c = await db.query.competitions.findFirst({ where: eq(schema.competitions.id, id) });
  if (!c) throw createError({ statusCode: 404, message: 'Competition not found' });

  return c;
}

/** Teams with point totals and member counts, highest score first. */
export async function teamStandings(event: H3Event, db: DB, competitionId: number) {
  // The subqueries name their columns in full on purpose: an unqualified "team_id" resolves to the wrong table.
  const teamPointsSql = sql<number>`coalesce((select sum(${schema.pointLedger.amount}) from "point_ledger" where "point_ledger"."team_id" = "teams"."id"), 0)`;
  const teamMemberCountSql = sql<number>`(select count(*) from "team_members" where "team_members"."team_id" = "teams"."id")`;

  const rows = await db
    .select({
      id: schema.teams.id,
      name: schema.teams.name,
      colour: schema.teams.colour,
      roleId: schema.teams.roleId,
      channelId: schema.teams.channelId,
      imageLarge: schema.teams.imageLarge,
      imageSmall: schema.teams.imageSmall,
      points: teamPointsSql,
      members: teamMemberCountSql,
    })
    .from(schema.teams)
    .where(eq(schema.teams.competitionId, competitionId));

  const standings = rows.map((t) => ({
    ...t,
    points: Number(t.points),
    members: Number(t.members),
    imageLarge: uploadUrl(event, t.imageLarge),
    imageSmall: uploadUrl(event, t.imageSmall),
  }));

  return standings.sort((a, b) => b.points - a.points);
}

type Standing = Awaited<ReturnType<typeof teamStandings>>[number];

/** What public pages, overlays and live updates may show about a team: no member counts, roles or channels. */
export function publicTeam(t: Standing) {
  return {
    id: t.id,
    name: t.name,
    colour: t.colour,
    points: t.points,
    imageSmall: t.imageSmall,
    imageLarge: t.imageLarge,
  };
}

/** Top individual contributors in a competition. */
export async function topContributors(db: DB, competitionId: number, limit = 10) {
  const rows = await db
    .select({
      userId: schema.pointLedger.userId,
      displayName: schema.users.displayName,
      discordId: schema.users.discordId,
      teamId: schema.pointLedger.teamId,
      points: sql<number>`sum(${schema.pointLedger.amount})`,
    })
    .from(schema.pointLedger)
    .innerJoin(schema.users, eq(schema.users.id, schema.pointLedger.userId))
    .where(eq(schema.pointLedger.competitionId, competitionId))
    .groupBy(schema.pointLedger.userId, schema.pointLedger.teamId)
    .orderBy(desc(sql`sum(${schema.pointLedger.amount})`))
    .limit(limit);

  return rows.map((r) => ({ ...r, points: Number(r.points) }));
}

export async function membership(db: DB, competitionId: number, userId: string) {
  return db.query.teamMembers.findFirst({
    where: and(
      eq(schema.teamMembers.competitionId, competitionId),
      eq(schema.teamMembers.userId, userId),
    ),
  });
}

/** Joins a user to the smallest team, picking at random between equally small ones. */
export async function joinBalanced(db: DB, competitionId: number, userId: string) {
  const existing = await membership(db, competitionId, userId);
  if (existing) return { teamId: existing.teamId, alreadyMember: true };

  const teamMemberCountSql = sql<number>`(select count(*) from "team_members" where "team_members"."team_id" = "teams"."id")`;

  const teams = await db
    .select({ id: schema.teams.id, members: teamMemberCountSql })
    .from(schema.teams)
    .where(eq(schema.teams.competitionId, competitionId));
  if (!teams.length) throw createError({ statusCode: 400, message: 'This competition has no teams yet' });

  const smallest = Math.min(...teams.map((t) => Number(t.members)));
  const choices = teams.filter((t) => Number(t.members) === smallest);
  const pick = choices[Math.floor(Math.random() * choices.length)]!;

  await db.insert(schema.teamMembers)
    .values({ competitionId, teamId: pick.id, userId })
    .onConflictDoNothing();

  // Two joins at the same moment could both insert; read back the stored row to be sure.
  const stored = await membership(db, competitionId, userId);
  return { teamId: stored!.teamId, alreadyMember: false };
}

export async function moveMember(db: DB, competitionId: number, userId: string, teamId: number) {
  const team = await db.query.teams.findFirst({
    where: and(eq(schema.teams.id, teamId), eq(schema.teams.competitionId, competitionId)),
  });
  if (!team) throw createError({ statusCode: 400, message: 'That team is not in this competition' });

  const previous = await membership(db, competitionId, userId);

  await db.insert(schema.teamMembers)
    .values({ competitionId, teamId, userId })
    .onConflictDoUpdate({
      target: [schema.teamMembers.competitionId, schema.teamMembers.userId],
      set: { teamId },
    });

  return { previousTeamId: previous?.teamId ?? null, teamId };
}

export interface Award {
  teamId: number;
  userId?: string | null;
  amount: number;
  reason: string;
  source: string;
  givenBy?: string | null;
}

/** Writes ledger entries and pushes the new scores to live overlays and pages. */
export async function awardPoints(event: H3Event, db: DB, competitionId: number, awards: Award[]) {
  const rows = awards
    .filter((a) => Number.isInteger(a.amount) && a.amount !== 0)
    .map((a) => ({ competitionId, ...a }));
  if (!rows.length) return;

  await insertMany(db, schema.pointLedger, rows);
  await publishScores(event, db, competitionId);
}

export async function publishScores(event: H3Event, db: DB, competitionId: number) {
  const standings = await teamStandings(event, db, competitionId);

  await publishLive(event, topics.competition(competitionId), {
    type: 'scores',
    at: Date.now(),
    teams: standings.map(publicTeam),
  });
}

/** Points over time per team, as cumulative totals in fixed buckets (default 15 minutes). */
export async function pointsGraph(db: DB, competitionId: number, bucketMinutes = 15) {
  const bucketSecs = bucketMinutes * 60;

  // `2` refers to the second selected column, the bucket.
  const rows = await db
    .select({
      teamId: schema.pointLedger.teamId,
      bucket: sql<number>`(${schema.pointLedger.createdAt} / ${bucketSecs}) * ${bucketSecs}`,
      points: sql<number>`sum(${schema.pointLedger.amount})`,
    })
    .from(schema.pointLedger)
    .where(eq(schema.pointLedger.competitionId, competitionId))
    .groupBy(schema.pointLedger.teamId, sql`2`)
    .orderBy(sql`2`);

  const buckets = [...new Set(rows.map((r) => Number(r.bucket)))].sort((a, b) => a - b);
  const teamIds = [...new Set(rows.map((r) => r.teamId))];

  const series = teamIds.map((teamId) => {
    let total = 0;

    const points = buckets.map((b) => {
      const row = rows.find((r) => r.teamId === teamId && Number(r.bucket) === b);
      total += Number(row?.points ?? 0);
      return total;
    });

    return { teamId, points };
  });

  return { bucketMinutes, buckets: buckets.map((b) => b * 1000), series };
}

/** Quick figures for the competition page: points in the last hour and lead changes. */
export async function quickStats(db: DB, competitionId: number) {
  const hourAgo = new Date(Date.now() - 3600_000);
  const hourAgoSecs = Math.floor(hourAgo.getTime() / 1000);

  const lastHour = await db
    .select({
      teamId: schema.pointLedger.teamId,
      points: sql<number>`sum(${schema.pointLedger.amount})`,
    })
    .from(schema.pointLedger)
    .where(and(
      eq(schema.pointLedger.competitionId, competitionId),
      sql`${schema.pointLedger.createdAt} >= ${hourAgoSecs}`,
    ))
    .groupBy(schema.pointLedger.teamId);

  const ledger = await db
    .select({ teamId: schema.pointLedger.teamId, amount: schema.pointLedger.amount })
    .from(schema.pointLedger)
    .where(eq(schema.pointLedger.competitionId, competitionId))
    .orderBy(schema.pointLedger.id);

  // Replay the ledger in order, counting each time a different team takes the lead.
  const totals = new Map<number, number>();
  let leader: number | null = null;
  let leadChanges = 0;

  for (const row of ledger) {
    totals.set(row.teamId, (totals.get(row.teamId) ?? 0) + row.amount);

    const top = [...totals.entries()].sort((a, b) => b[1] - a[1])[0]![0];
    if (leader !== null && top !== leader) leadChanges++;
    leader = top;
  }

  return {
    lastHour: lastHour.map((r) => ({ teamId: r.teamId, points: Number(r.points) })),
    leadChanges,
  };
}

/** A random content item of a type, preferring ones never used, then the least recently used. */
export async function nextContent(db: DB, guildId: string, type: string) {
  const sameType = and(eq(schema.eventContent.guildId, guildId), eq(schema.eventContent.type, type));

  const unused = await db
    .select()
    .from(schema.eventContent)
    .where(and(sameType, isNull(schema.eventContent.lastUsedAt)))
    .orderBy(sql`random()`)
    .limit(1);

  let pick = unused[0];

  if (!pick) {
    const leastRecent = await db
      .select()
      .from(schema.eventContent)
      .where(sameType)
      .orderBy(schema.eventContent.lastUsedAt)
      .limit(1);
    pick = leastRecent[0];
  }

  if (!pick) return null;

  await db.update(schema.eventContent)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.eventContent.id, pick.id));

  return pick;
}

/** One particular entry, for "Run now" on the website. Marked as used, like nextContent's pick. */
export async function claimContent(db: DB, guildId: string, id: number) {
  const pick = await db.query.eventContent.findFirst({
    where: and(eq(schema.eventContent.id, id), eq(schema.eventContent.guildId, guildId)),
  });
  if (!pick) return null;

  await db.update(schema.eventContent)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.eventContent.id, pick.id));

  return pick;
}

/**
 * Scores a finished quick event. 'share': each team earns the reward scaled by the share of its
 * members who answered correctly. 'first': the first correct answer earns the full reward for its team.
 * Each correct player is credited with an equal part of their team's points, so profiles show contributions.
 */
export async function scoreRun(db: DB, runId: number, reward: number, mode: 'share' | 'first') {
  const run = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, runId) });
  if (!run) throw createError({ statusCode: 404, message: 'Run not found' });

  // rowid is the order answers arrived in; created_at only has whole seconds, so it cannot break ties.
  const answers = await db.select()
    .from(schema.eventAnswers)
    .where(eq(schema.eventAnswers.runId, runId))
    .orderBy(sql`rowid`);
  const correct = answers.filter((a) => a.correct);

  const awards = mode === 'first'
    ? firstAwards(run.type, runId, correct, reward)
    : await shareAwards(db, run.type, runId, correct, reward);

  return { run, awards, answered: answers.length, correct: correct.length };
}

type Answer = typeof schema.eventAnswers.$inferSelect;

/** The first correct answer wins the whole reward for its team. */
function firstAwards(type: string, runId: number, correct: Answer[], reward: number): Award[] {
  const winner = correct[0];
  if (!winner) return [];

  return [{
    teamId: winner.teamId,
    userId: winner.userId,
    amount: reward,
    reason: `${type} win`,
    source: `event:${runId}`,
  }];
}

/**
 * Each team earns the reward scaled by the share of its members who got it right,
 * so a big team does not win just by being big. Points are split between those players.
 */
async function shareAwards(db: DB, type: string, runId: number, correct: Answer[], reward: number): Promise<Award[]> {
  const teamIds = [...new Set(correct.map((a) => a.teamId))];
  if (!teamIds.length) return [];

  const sizes = await db.select({ teamId: schema.teamMembers.teamId, n: sql<number>`count(*)` })
    .from(schema.teamMembers)
    .where(inArray(schema.teamMembers.teamId, teamIds))
    .groupBy(schema.teamMembers.teamId);

  const awards: Award[] = [];

  for (const teamId of teamIds) {
    const players = correct.filter((a) => a.teamId === teamId);
    const members = Number(sizes.find((s) => s.teamId === teamId)?.n ?? 0);
    const size = Math.max(members, players.length);

    const teamPoints = Math.round(reward * (players.length / size));
    if (teamPoints <= 0) continue;

    // Split between the correct players; any remainder goes to the earliest answers.
    const base = Math.floor(teamPoints / players.length);
    let extra = teamPoints - base * players.length;

    for (const p of players) {
      const amount = base + (extra > 0 ? 1 : 0);
      extra--;

      if (amount > 0) {
        awards.push({ teamId, userId: p.userId, amount, reason: `${type} correct`, source: `event:${runId}` });
      }
    }
  }

  return awards;
}
