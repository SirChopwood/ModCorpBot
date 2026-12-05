import { drizzle } from 'drizzle-orm/d1';
import { getTableColumns, sql } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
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

/** Drizzle cannot run an update with nothing to set, so reject an empty change as a bad request. */
export function requireChanges(set: Record<string, unknown>) {
  if (!Object.keys(set).length) throw createError({ statusCode: 400, message: 'Nothing to change' });
}

/** D1 allows at most 100 bound parameters in one statement. */
const D1_MAX_PARAMS = 100;

/**
 * Inserts many rows. Drizzle binds every column of every row, so each statement holds as many rows
 * as fit under D1's parameter limit, and all statements go in one batch: one round trip, all or nothing.
 */
export async function insertMany<T extends SQLiteTable>(db: DB, table: T, values: T['$inferInsert'][]) {
  if (!values.length) return;

  const columnCount = Object.keys(getTableColumns(table)).length;
  const perStatement = Math.max(1, Math.floor(D1_MAX_PARAMS / columnCount));

  const statements = [];
  for (let i = 0; i < values.length; i += perStatement) {
    const chunk = values.slice(i, i + perStatement);
    statements.push(db.insert(table).values(chunk));
  }

  await db.batch(statements as [typeof statements[number], ...typeof statements]);
}

/** Bump the config revision so the bot reloads settings, permissions and groups within a few seconds. */
export async function bumpRevision(db: DB) {
  await db
    .insert(schema.meta)
    .values({ key: 'revision', value: '1' })
    .onConflictDoUpdate({
      target: schema.meta.key,
      set: { value: sql`cast(${schema.meta.value} as integer) + 1` },
    });
}

export async function getRevision(db: DB) {
  const row = await db.query.meta.findFirst({ where: (m, { eq }) => eq(m.key, 'revision') });

  return row ? Number(row.value) : 0;
}

export async function audit(db: DB, actor: string, action: string, target?: string, details?: Record<string, unknown>) {
  await db.insert(schema.auditLog).values({ actor, action, target, details });
}
