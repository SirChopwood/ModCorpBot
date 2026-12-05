import { eq } from 'drizzle-orm';
import type { PermissionTarget } from '../../../../../database/schema';

const TARGETS: PermissionTarget[] = ['role', 'user', 'group', 'twitch_role'];
const KEY = /^(\*|[a-z0-9-]+\.(\*|[a-z0-9-.]+))$/;

/** Grant a permission key to a role, user, group or Twitch role in this server. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, 'core.permissions');
  const body = await readBody<{ key: string; targetType: PermissionTarget; targetId: string }>(event);

  const key = body.key?.trim().toLowerCase();
  const targetId = body.targetId?.trim();
  if (!key || !KEY.test(key)) throw createError({ statusCode: 400, message: 'Keys look like module.action, module.* or *' });
  if (!TARGETS.includes(body.targetType)) throw createError({ statusCode: 400, message: 'Unknown target type' });
  if (!targetId) throw createError({ statusCode: 400, message: 'Choose who gets the permission' });

  const db = useDB(event);

  if (body.targetType === 'group') {
    const group = await db.query.userGroups.findFirst({ where: eq(schema.userGroups.id, targetId) });
    if (!group) throw createError({ statusCode: 400, message: 'Unknown group' });

    // Open groups let any member add others, so membership could spread to anyone.
    if (group.mode !== 'managed') {
      throw createError({ statusCode: 400, message: 'Only managed groups can hold permissions. Make the group managed first.' });
    }
  }

  const [rule] = await db.insert(schema.permissions)
    .values({ guildId, key, targetType: body.targetType, targetId, createdBy: user.id })
    .returning();
  await bumpRevision(db);
  await audit(db, user.id, 'permission.grant', guildId, { key, targetType: body.targetType, targetId });

  return rule;
});
