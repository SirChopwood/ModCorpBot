import { eq } from 'drizzle-orm';

/** The bot reports an action as done or failed. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const body = await readBody<{ status: 'done' | 'failed'; result?: string }>(event);

  if (body.status !== 'done' && body.status !== 'failed') {
    throw createError({ statusCode: 400, message: 'Status must be done or failed' });
  }

  const id = Number(getRouterParam(event, 'id'));
  const result = body.result?.slice(0, 1000) ?? null;

  await useDB(event)
    .update(schema.botActions)
    .set({ status: body.status, result })
    .where(eq(schema.botActions.id, id));

  return { ok: true };
});
