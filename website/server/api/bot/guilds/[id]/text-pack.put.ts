// /locale in Discord. The bot has already checked the user's permission.
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const { pack } = await readBody<{ pack: string | null }>(event);
  const db = useDB(event);

  await setTextPack(db, guildId, pack);
  await audit(db, 'bot', 'text-pack.set', guildId, { pack });

  return { ok: true };
});
