import { and, eq } from 'drizzle-orm';

/** Whether this raid's points are already in the ledger. */
async function pointsWritten(db: DB, raidId: number) {
  const row = await db.query.pointLedger.findFirst({ where: eq(schema.pointLedger.source, `raid:${raidId}`) });
  return !!row;
}

/**
 * Ends a raid and awards its points: the raid's total split by checks passed (see raidAwards).
 *
 * The results are worked out first, then the raid is claimed as finished (with its results) in one
 * conditional update. Only the request that wins the claim awards points, so a retried or
 * repeated request cannot award twice; it gets the saved results instead.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);

  const raid = await requireRaid(db, getRouterParam(event, 'id'));
  if (raid.status === 'cancelled') throw createError({ statusCode: 400, message: 'This raid was cancelled' });

  // A retry after a lost response gets the saved results again.
  if (raid.status === 'finished') {
    // If an earlier finish died after claiming the raid but before writing points, write them now.
    const owed = await raidAwards(db, raid.id, raid.snapshot.scoring);
    if (owed.awards.length && !(await pointsWritten(db, raid.id))) {
      await awardPoints(event, db, raid.competitionId, owed.awards);
    }

    return { results: raid.results, teams: await teamStandings(event, db, raid.competitionId) };
  }

  // Work out the points. Choices cannot change now: resolving only rolls while the raid runs.
  const { awards, totalPasses, players } = await raidAwards(db, raid.id, raid.snapshot.scoring);

  const byTeam: Record<string, number> = {};
  for (const a of awards) byTeam[a.teamId] = (byTeam[a.teamId] ?? 0) + a.amount;

  const results = { total: raid.snapshot.scoring.total, totalPasses, players, byTeam };

  // Claim the raid. If another request (a finish or a cancel) got there first, stop here.
  const claimed = await db.update(schema.raids)
    .set({ status: 'finished', finishedAt: new Date(), results })
    .where(and(eq(schema.raids.id, raid.id), eq(schema.raids.status, 'running')))
    .returning({ id: schema.raids.id });

  if (!claimed.length) throw createError({ statusCode: 409, message: 'Raid changed while finishing' });

  await awardPoints(event, db, raid.competitionId, awards);

  // Everyone who picked a class played, for their profile.
  const playerRows = await db.select({ userId: schema.raidPlayers.userId })
    .from(schema.raidPlayers)
    .where(eq(schema.raidPlayers.raidId, raid.id));

  const participation = playerRows.map((p) => ({ userId: p.userId, kind: 'raid', refId: String(raid.id) }));
  await insertMany(db, schema.participation, participation);

  await db.update(schema.eventRuns)
    .set({ status: 'finished', finishedAt: new Date(), results })
    .where(eq(schema.eventRuns.id, raid.eventRunId));

  // The overlay says goodbye, then hides itself.
  await publishRaidOverlay(event, raid.competitionId, farewellOverlay(raid.snapshot.name, 'Raid Ending'));

  return { results, teams: await teamStandings(event, db, raid.competitionId) };
});
