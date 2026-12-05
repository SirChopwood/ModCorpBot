interface ReportedModule {
  name: string;
  description: string;
  dependencies: string[];
  defaults: Record<string, unknown>;
}

interface ReportedModules {
  modules: ReportedModule[];
  failed: Record<string, string>;
  textPacks: string[];
}

/** The bot reports its loaded modules, their settings defaults, failures and the text packs it found. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const body = await readBody<ReportedModules>(event);
  const db = useDB(event);

  // Modules that loaded: save their details and clear any earlier failure.
  for (const m of body.modules ?? []) {
    const set = {
      description: m.description,
      dependencies: m.dependencies,
      defaults: m.defaults,
      failed: null,
      updatedAt: new Date(),
    };
    await db.insert(schema.modules)
      .values({ name: m.name, ...set })
      .onConflictDoUpdate({ target: schema.modules.name, set });
  }

  // Modules that failed to load: record why.
  for (const [name, reason] of Object.entries(body.failed ?? {})) {
    await db.insert(schema.modules)
      .values({ name, failed: reason })
      .onConflictDoUpdate({ target: schema.modules.name, set: { failed: reason, updatedAt: new Date() } });
  }

  const packs = JSON.stringify(body.textPacks ?? []);
  await db.insert(schema.meta)
    .values({ key: 'textPacks', value: packs })
    .onConflictDoUpdate({ target: schema.meta.key, set: { value: packs } });

  return { ok: true };
});
