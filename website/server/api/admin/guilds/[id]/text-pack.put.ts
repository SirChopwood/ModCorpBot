/** Choose which text pack the bot uses in this server. An empty value clears the choice. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, 'core.locale');
  const { pack } = await readBody<{ pack: string | null }>(event);
  const db = useDB(event);

  await setTextPack(db, guildId, pack || null);
  await audit(db, user.id, 'text-pack.set', guildId, { pack });

  return { ok: true };
});
