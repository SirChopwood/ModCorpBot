import { eq } from 'drizzle-orm';

/** Shared by the bot routes (/module, /locale) and the admin panel, so both behave the same. */

interface ModulePatch {
  enabled?: boolean;
  settings?: Record<string, unknown>;
}

export async function setModuleState(db: DB, guildId: string, module: string, patch: ModulePatch) {
  if (module === 'core' && patch.enabled === false) {
    throw createError({ statusCode: 400, message: 'The core module cannot be turned off' });
  }

  // On conflict, only overwrite the parts the patch actually gives.
  const changes = {
    ...(patch.enabled !== undefined && { enabled: patch.enabled }),
    ...(patch.settings !== undefined && { settings: patch.settings }),
  };

  const insert = db.insert(schema.guildModules)
    .values({ guildId, module, enabled: patch.enabled ?? true, settings: patch.settings ?? {} });
  const target = [schema.guildModules.guildId, schema.guildModules.module];

  // An empty patch only creates the row if it is missing.
  if (Object.keys(changes).length) {
    await insert.onConflictDoUpdate({ target, set: changes });
  } else {
    await insert.onConflictDoNothing({ target });
  }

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

  await db.update(schema.guilds)
    .set({ textPack: pack, updatedAt: new Date() })
    .where(eq(schema.guilds.id, guildId));

  await bumpRevision(db);
}
