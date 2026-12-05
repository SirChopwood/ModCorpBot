// /module enable|disable in Discord. The bot has already checked the user's permission.
export default defineEventHandler(async (event) => {
  requireBot(event);
  const guildId = getRouterParam(event, 'id')!;
  const module = getRouterParam(event, 'name')!;
  const { enabled } = await readBody<{ enabled: boolean }>(event);
  const db = useDB(event);

  await setModuleState(db, guildId, module, { enabled });
  await audit(db, 'bot', enabled ? 'module.enable' : 'module.disable', guildId, { module });

  return { ok: true };
});
