/** Turn a module on or off, or save its settings, for one server. The bot picks it up within seconds. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const module = getRouterParam(event, 'name')!;
  const user = await requirePermission(event, guildId, 'core.modules');
  const body = await readBody<{ enabled?: boolean; settings?: Record<string, unknown> }>(event);

  const { settings } = body;
  const settingsIsObject = typeof settings === 'object' && settings !== null && !Array.isArray(settings);
  if (settings !== undefined && !settingsIsObject) {
    throw createError({ statusCode: 400, message: 'Settings must be an object' });
  }

  const db = useDB(event);
  await setModuleState(db, guildId, module, { enabled: body.enabled, settings: body.settings });
  await audit(db, user.id, 'module.update', guildId, { module, ...body });

  return { ok: true };
});
