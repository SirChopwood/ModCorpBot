import { eq, or } from 'drizzle-orm';

/**
 * Add a member by Discord username or Twitch login (they must have signed in once).
 * Managed groups: managers only. Open groups: any member can add others as members.
 * Posting an existing member with a new role changes their role (managers only).
 */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const id = getRouterParam(event, 'id')!;
  const body = await readBody<{ name?: string; userId?: string; role?: 'member' | 'manager' }>(event);
  const db = useDB(event);

  const group = await db.query.userGroups.findFirst({ where: eq(schema.userGroups.id, id) });
  if (!group) throw createError({ statusCode: 404, message: 'Group not found' });

  const manager = await isGroupManager(event, user, id);
  const me = await db.query.userGroupMembers.findFirst({
    where: (m, { and }) => and(eq(m.groupId, id), eq(m.userId, user.id)),
  });
  const role = body.role === 'manager' ? 'manager' : 'member';

  const memberAddingMember = group.mode === 'open' && me && role === 'member';
  if (!manager && !memberAddingMember) {
    throw createError({ statusCode: 403, message: 'You cannot add people to this group' });
  }

  // Look the person up by site user id if given, otherwise by Discord username or Twitch login.
  const name = body.name?.trim().replace(/^@/, '').toLowerCase();
  let target: typeof schema.users.$inferSelect | undefined;
  if (body.userId) {
    target = await db.query.users.findFirst({ where: eq(schema.users.id, body.userId) });
  } else if (name) {
    target = await db.query.users.findFirst({
      where: or(eq(schema.users.discordUsername, name), eq(schema.users.twitchLogin, name)),
    });
  }
  if (!target) {
    throw createError({ statusCode: 404, message: 'No user with that Discord username or Twitch login has signed in yet' });
  }

  const insert = db.insert(schema.userGroupMembers)
    .values({ groupId: id, userId: target.id, role, addedBy: user.id });
  const memberKey = [schema.userGroupMembers.groupId, schema.userGroupMembers.userId];

  // Only managers can change the role of someone already in the group.
  if (manager) {
    await insert.onConflictDoUpdate({ target: memberKey, set: { role } });
  } else {
    await insert.onConflictDoNothing({ target: memberKey });
  }
  await bumpRevision(db);
  await audit(db, user.id, 'group.member.add', id, { userId: target.id, role });

  return { ok: true };
});
