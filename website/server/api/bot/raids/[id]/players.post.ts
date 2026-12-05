/**
 * A player picks (or changes) their class. They must be on a team in the competition.
 * Returns { accepted, reason } rather than an error, so the bot can reply helpfully.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = asRecord(await readBody(event));

  const raid = await requireRaid(db, getRouterParam(event, 'id'));
  if (raid.status !== 'running') return { accepted: false, reason: 'closed' as const };

  // Only a class copied into this run counts, never one from the server's live list.
  const classId = Number(body.classId);
  const playerClass = raid.snapshot.classes.find((c) => c.id === classId);
  if (!playerClass) throw createError({ statusCode: 400, message: 'Unknown class' });

  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const member = await membership(db, raid.competitionId, user.id);
  if (!member) return { accepted: false, reason: 'no-team' as const };

  await db.insert(schema.raidPlayers)
    .values({ raidId: raid.id, userId: user.id, teamId: member.teamId, classId: playerClass.id })
    .onConflictDoUpdate({
      target: [schema.raidPlayers.raidId, schema.raidPlayers.userId],
      set: { classId: playerClass.id },
    });

  return { accepted: true as const, className: playerClass.name };
});
