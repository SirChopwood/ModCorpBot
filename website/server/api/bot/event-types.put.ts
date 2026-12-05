/**
 * The bot reports the event types its modules provide, with the fields each one's content needs,
 * so the website's content editor can show the right form.
 */
export interface EventTypeInfo {
  name: string;
  module: string;
  label: string;
  description: string;
  fields: {
    key: string;
    label: string;
    type: 'text' | 'textarea' | 'list' | 'image';
    required?: boolean;
    help?: string;
  }[];
}

export default defineEventHandler(async (event) => {
  requireBot(event);
  const body = await readBody<{ types: EventTypeInfo[] }>(event);
  if (!Array.isArray(body.types)) throw createError({ statusCode: 400, message: 'Expected { types: [] }' });

  const db = useDB(event);
  const value = JSON.stringify(body.types);

  await db.insert(schema.meta)
    .values({ key: 'eventTypes', value })
    .onConflictDoUpdate({ target: schema.meta.key, set: { value } });

  return { ok: true, count: body.types.length };
});
