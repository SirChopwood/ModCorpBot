import { eq } from 'drizzle-orm';

/** One server's overview for the admin panel: modules with their state and settings, and text packs. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const guildId = getRouterParam(event, 'id')!;
  const db = useDB(event);

  const guild = await db.query.guilds.findFirst({ where: eq(schema.guilds.id, guildId) });
  if (!guild) throw createError({ statusCode: 404, message: 'Unknown server' });

  const [canModules, canPermissions, canLocale] = await Promise.all(
    ['core.modules', 'core.permissions', 'core.locale'].map((k) => hasPermission(event, user, guildId, k)),
  );
  if (!canModules && !canPermissions && !canLocale) {
    throw createError({ statusCode: 403, message: 'You cannot manage this server' });
  }

  const [moduleRows, states, textPacks] = await Promise.all([
    db.select().from(schema.modules),
    db.select().from(schema.guildModules).where(eq(schema.guildModules.guildId, guildId)),
    availableTextPacks(db),
  ]);

  const modules = moduleRows.map((m) => {
    const state = states.find((s) => s.module === m.name);
    return {
      name: m.name,
      description: m.description,
      dependencies: m.dependencies,
      failed: m.failed,
      enabled: m.name === 'core' ? true : (state?.enabled ?? true),
      defaults: m.defaults,
      settings: { ...m.defaults, ...state?.settings },
    };
  });

  return {
    guild: { id: guild.id, name: guild.name, icon: guild.icon, textPack: guild.textPack },
    can: { modules: canModules, permissions: canPermissions, locale: canLocale },
    textPacks,
    modules,
  };
});
