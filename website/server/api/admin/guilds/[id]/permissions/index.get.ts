import { eq } from 'drizzle-orm';

/** Permission rules for one server, plus the roles and groups to pick from. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  await requirePermission(event, guildId, 'core.permissions');
  const db = useDB(event);

  const groupColumns = {
    id: schema.userGroups.id,
    name: schema.userGroups.name,
    mode: schema.userGroups.mode,
  };

  const [rules, roles, groups] = await Promise.all([
    db.select().from(schema.permissions).where(eq(schema.permissions.guildId, guildId)),
    guildRoles(event, guildId),
    db.select(groupColumns).from(schema.userGroups),
  ]);

  return { rules, roles, groups };
});
