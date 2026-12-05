import { and, eq } from 'drizzle-orm';

/** Managers can rename a group or switch it between open and managed. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const id = getRouterParam(event, 'id')!;
  if (!(await isGroupManager(event, user, id))) throw createError({ statusCode: 403, message: 'Only managers can change this group' });
  const body = await readBody<{ name?: string; description?: string; mode?: 'open' | 'managed' }>(event);
  const db = useDB(event);

  if (body.mode === 'open') {
    const used = await db.query.permissions.findFirst({ where: and(eq(schema.permissions.targetType, 'group'), eq(schema.permissions.targetId, id)) });
    if (used) throw createError({ statusCode: 400, message: 'This group holds permissions, so it must stay managed' });
  }

  const set = {
    ...(body.name?.trim() && { name: body.name.trim() }),
    ...(body.description !== undefined && { description: body.description.trim() }),
    ...((body.mode === 'open' || body.mode === 'managed') && { mode: body.mode }),
  };
  if (Object.keys(set).length) await db.update(schema.userGroups).set(set).where(eq(schema.userGroups.id, id));
  await audit(db, user.id, 'group.update', id, set);
  return { ok: true };
});
