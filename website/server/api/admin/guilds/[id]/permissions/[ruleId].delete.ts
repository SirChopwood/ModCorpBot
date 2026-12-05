import { and, eq } from 'drizzle-orm';

/** Removes one permission rule from this server. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const ruleId = Number(getRouterParam(event, 'ruleId'));
  const user = await requirePermission(event, guildId, 'core.permissions');
  const db = useDB(event);

  const [removed] = await db.delete(schema.permissions)
    .where(and(eq(schema.permissions.id, ruleId), eq(schema.permissions.guildId, guildId)))
    .returning();
  if (!removed) throw createError({ statusCode: 404, message: 'Rule not found' });

  await bumpRevision(db);
  await audit(db, user.id, 'permission.revoke', guildId, {
    key: removed.key,
    targetType: removed.targetType,
    targetId: removed.targetId,
  });

  return { ok: true };
});
