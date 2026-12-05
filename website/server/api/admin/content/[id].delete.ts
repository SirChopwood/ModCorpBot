import { eq } from 'drizzle-orm';

export default defineEventHandler(async (event) => {
  const db = useDB(event);
  const id = Number(getRouterParam(event, 'id'));

  const row = await db.query.eventContent.findFirst({ where: eq(schema.eventContent.id, id) });
  if (!row) throw createError({ statusCode: 404, message: 'Not found' });
  await requirePermission(event, row.guildId, TEAMS_CONTENT);

  await db.delete(schema.eventContent).where(eq(schema.eventContent.id, id));

  return { ok: true };
});
