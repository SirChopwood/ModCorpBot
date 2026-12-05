import { eq } from 'drizzle-orm';

/** Shared by the bot routes (/module, /locale) and the admin panel, so both behave the same. */

export async function setModuleState(db: DB, guildId: string, module: string, patch: { enabled?: boolean; settings?: Record<string, unknown> }) {
  if (module === 'core' && patch.enabled === false) throw createError({ statusCode: 400, message: 'The core module cannot be turned off' });
  await db.insert(schema.guildModules)
    .values({ guildId, module, enabled: patch.enabled ?? true, settings: patch.settings ?? {} })
    .onConflictDoUpdate({
      target: [schema.guildModules.guildId, schema.guildModules.module],
      set: { ...(patch.enabled !== undefined && { enabled: patch.enabled }), ...(patch.settings !== undefined && { settings: patch.settings }) },
    });
  await bumpRevision(db);
}

export async function availableTextPacks(db: DB): Promise<string[]> {
  const row = await db.query.meta.findFirst({ where: eq(schema.meta.key, 'textPacks') });
  return row ? (JSON.parse(row.value) as string[]) : [];
}

export async function setTextPack(db: DB, guildId: string, pack: string | null) {
  if (pack !== null && !(await availableTextPacks(db)).includes(pack)) {
    throw createError({ statusCode: 400, message: `Unknown text pack ${pack}` });
  }
  await db.update(schema.guilds).set({ textPack: pack, updatedAt: new Date() }).where(eq(schema.guilds.id, guildId));
  await bumpRevision(db);
}
