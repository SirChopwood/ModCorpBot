import { and, eq, isNull } from 'drizzle-orm';

/**
 * A player picks their action for a round. They can change their mind until the round resolves.
 * Returns { accepted, reason } rather than an error, so the bot can reply helpfully.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = asRecord(await readBody(event));

  const raid = await requireRaid(db, getRouterParam(event, 'id'));
  if (raid.status !== 'running') return { accepted: false, reason: 'closed' as const };

  const { encounter, round } = readRoundKey(body);
  const option = Number(body.option);

  const exists = raid.snapshot.data.encounters[encounter]?.rounds[round]?.options[option];
  if (!Number.isSafeInteger(option) || !exists) throw createError({ statusCode: 400, message: 'Unknown option' });

  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const player = await db.query.raidPlayers.findFirst({
    where: and(eq(schema.raidPlayers.raidId, raid.id), eq(schema.raidPlayers.userId, user.id)),
  });
  if (!player) return { accepted: false, reason: 'no-class' as const };

  // Once a round is rolled it is closed, even to players who had not chosen yet:
  // a late choice would otherwise be rolled by a repeated resolve and change the results.
  if (await roundResolved(db, raid.id, encounter, round)) return { accepted: false, reason: 'resolved' as const };

  // A first choice inserts, a change of mind updates, and a choice already rolled is left alone.
  const saved = await db.insert(schema.raidRounds)
    .values({ raidId: raid.id, encounter, round, userId: user.id, teamId: player.teamId, option })
    .onConflictDoUpdate({
      target: [schema.raidRounds.raidId, schema.raidRounds.encounter, schema.raidRounds.round, schema.raidRounds.userId],
      set: { option },
      setWhere: isNull(schema.raidRounds.passed),
    })
    .returning({ userId: schema.raidRounds.userId });

  if (!saved.length) return { accepted: false, reason: 'resolved' as const };

  return { accepted: true as const };
});
