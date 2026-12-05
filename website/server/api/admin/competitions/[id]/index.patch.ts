/** Rename, open or close signups, change the event schedule, or end the competition. */
export default defineEventHandler(async (event) => {
  const id = Number(getRouterParam(event, 'id'));
  const { db, competition, user } = await requireCompetition(event, id);
  const patch = await readBody<CompetitionPatch>(event);

  const updated = await updateCompetition(event, db, id, patch);
  await audit(db, user.id, 'competition.update', competition.guildId, { id, ...patch });

  return updated;
});
