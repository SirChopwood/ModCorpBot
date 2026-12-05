import { eq } from 'drizzle-orm';

const MANAGE_KEYS = ['core.modules', 'core.permissions', 'core.locale'];

/** Servers the signed-in user can manage, for the server switcher. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event);
  const guilds = await useDB(event)
    .select()
    .from(schema.guilds)
    .where(eq(schema.guilds.present, true));

  const visible = [];
  for (const g of guilds) {
    const checks = await Promise.all(MANAGE_KEYS.map((k) => hasPermission(event, user, g.id, k)));
    if (checks.some(Boolean)) visible.push({ id: g.id, name: g.name, icon: g.icon });
  }

  return visible;
});
