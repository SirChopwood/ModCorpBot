import { notInArray } from 'drizzle-orm';

interface ReportedGuild {
  id: string;
  name: string;
  icon: string | null;
}

/** The bot reports the servers it is in. Servers it left are kept but marked not present. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const reported = await readBody<ReportedGuild[]>(event);
  if (!Array.isArray(reported)) throw createError({ statusCode: 400, message: 'Expected a list of servers' });
  const db = useDB(event);

  for (const g of reported) {
    await db.insert(schema.guilds)
      .values({ id: g.id, name: g.name, icon: g.icon, present: true })
      .onConflictDoUpdate({
        target: schema.guilds.id,
        set: { name: g.name, icon: g.icon, present: true, updatedAt: new Date() },
      });
  }

  // Everything not in the report is gone (or, with an empty report, every server is).
  const ids = reported.map((g) => g.id);
  const notReported = ids.length ? notInArray(schema.guilds.id, ids) : undefined;
  await db.update(schema.guilds).set({ present: false }).where(notReported);
  await bumpRevision(db);

  return { ok: true };
});
