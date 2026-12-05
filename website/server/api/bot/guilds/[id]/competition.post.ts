/** Start a competition. Fails if the server already has an active one. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const body = await readBody<{ name: string; by?: string }>(event);
  const db = useDB(event);

  const competition = await createCompetition(db, guildId, body.name);
  await audit(db, body.by ?? 'bot', 'competition.create', guildId, { id: competition.id, name: competition.name });
  await bumpRevision(db);

  return { competition, teams: [] };
});
