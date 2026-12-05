/** Start a competition from the website. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, TEAMS_MANAGE);
  const db = useDB(event);
  const { name } = await readBody<{ name: string }>(event);

  const competition = await createCompetition(db, guildId, name);
  await audit(db, user.id, 'competition.create', guildId, { id: competition.id, name: competition.name });
  await bumpRevision(db);

  return competition;
});
