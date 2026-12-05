/** Rename, open or close signups, change the event schedule, or end the competition. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const patch = await readBody<CompetitionPatch>(event);

  const competition = await updateCompetition(event, db, id, patch);
  await audit(db, 'bot', 'competition.update', competition.guildId, { id, ...patch });

  return { competition, teams: await teamStandings(event, db, id) };
});
