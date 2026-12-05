import { sql } from 'drizzle-orm';

// The bot calls this while paused, to find out when the API and database are back.
export default defineEventHandler(async (event) => {
  requireBot(event);
  await useDB(event).run(sql`select 1`);
  return { ok: true };
});
