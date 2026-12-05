/** Any signed-in user can create a group and becomes its first manager. Groups start managed. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const body = await readBody<{ name: string; description?: string; mode?: 'open' | 'managed' }>(event);

  const name = body.name?.trim();
  if (!name) throw createError({ statusCode: 400, message: 'Give the group a name' });

  const db = useDB(event);
  const [group] = await db.insert(schema.userGroups)
    .values({
      name,
      description: body.description?.trim() ?? '',
      mode: body.mode === 'open' ? 'open' : 'managed',
      createdBy: user.id,
    })
    .returning();

  await db.insert(schema.userGroupMembers).values({ groupId: group!.id, userId: user.id, role: 'manager', addedBy: user.id });
  await bumpRevision(db);
  await audit(db, user.id, 'group.create', group!.id, { name });

  return group;
});
