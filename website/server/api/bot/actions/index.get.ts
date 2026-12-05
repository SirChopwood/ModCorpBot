import { eq } from 'drizzle-orm';

/** Work queued by the website. The bot fetches this whenever the config revision changes. */
export default defineEventHandler(async (event) => {
  requireBot(event);

  return useDB(event)
    .select()
    .from(schema.botActions)
    .where(eq(schema.botActions.status, 'pending'))
    .orderBy(schema.botActions.id)
    .limit(50);
});
