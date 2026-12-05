import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import type { H3Event } from 'h3';
import * as schema from '../database/schema';

export { schema };

export function cloudflareEnv(event: H3Event) {
  const env = event.context.cloudflare?.env;
  if (!env) throw createError({ statusCode: 500, message: 'Cloudflare bindings are not available' });
  return env;
}

export function useDB(event: H3Event) {
  return drizzle(cloudflareEnv(event).DB, { schema });
}

export type DB = ReturnType<typeof useDB>;

/** Bump the config revision so the bot reloads settings, permissions and groups within a few seconds. */
export async function bumpRevision(db: DB) {
  await db
    .insert(schema.meta)
    .values({ key: 'revision', value: '1' })
    .onConflictDoUpdate({ target: schema.meta.key, set: { value: sql`cast(${schema.meta.value} as integer) + 1` } });
}

export async function getRevision(db: DB) {
  const row = await db.query.meta.findFirst({ where: (m, { eq }) => eq(m.key, 'revision') });
  return row ? Number(row.value) : 0;
}

export async function audit(db: DB, actor: string, action: string, target?: string, details?: Record<string, unknown>) {
  await db.insert(schema.auditLog).values({ actor, action, target, details });
}
