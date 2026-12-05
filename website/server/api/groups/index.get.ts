import { eq, sql } from 'drizzle-orm';

/** All groups, with member counts and the signed-in user's role in each (if any). */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const db = useDB(event);

  const memberCount = sql<number>`(
    select count(*) from ${schema.userGroupMembers}
    where ${schema.userGroupMembers.groupId} = ${schema.userGroups.id}
  )`;

  const groups = await db
    .select({
      id: schema.userGroups.id,
      name: schema.userGroups.name,
      description: schema.userGroups.description,
      mode: schema.userGroups.mode,
      members: memberCount,
    })
    .from(schema.userGroups);

  const mine = await db.select()
    .from(schema.userGroupMembers)
    .where(eq(schema.userGroupMembers.userId, user.id));

  return groups.map((g) => ({
    ...g,
    myRole: mine.find((m) => m.groupId === g.id)?.role ?? null,
  }));
});
