import { eq } from 'drizzle-orm';

/** One group with its members, the signed-in user's role in it, and what they are allowed to do. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const id = getRouterParam(event, 'id')!;
  const db = useDB(event);

  const group = await db.query.userGroups.findFirst({ where: eq(schema.userGroups.id, id) });
  if (!group) throw createError({ statusCode: 404, message: 'Group not found' });

  const members = await db
    .select({
      userId: schema.users.id,
      displayName: schema.users.displayName,
      discordUsername: schema.users.discordUsername,
      twitchLogin: schema.users.twitchLogin,
      role: schema.userGroupMembers.role,
    })
    .from(schema.userGroupMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.userGroupMembers.userId))
    .where(eq(schema.userGroupMembers.groupId, id));

  const myRole = members.find((m) => m.userId === user.id)?.role ?? null;
  const manager = await isGroupManager(event, user, id);

  // In open groups any member can add people; otherwise only managers can.
  const canAdd = manager || (group.mode === 'open' && myRole !== null);

  return {
    group,
    members,
    myRole,
    can: { manage: manager, add: canAdd },
  };
});
