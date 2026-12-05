import { and, eq } from 'drizzle-orm';

/** Managers can remove anyone; members can remove themselves. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const id = getRouterParam(event, 'id')!;
  const userId = getRouterParam(event, 'userId')!;

  if (userId !== user.id && !(await isGroupManager(event, user, id))) {
    throw createError({ statusCode: 403, message: 'Only managers can remove other members' });
  }

  const db = useDB(event);
  await db.delete(schema.userGroupMembers)
    .where(and(eq(schema.userGroupMembers.groupId, id), eq(schema.userGroupMembers.userId, userId)));
  await bumpRevision(db);
  await audit(db, user.id, 'group.member.remove', id, { userId });

  return { ok: true };
});
