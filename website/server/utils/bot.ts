import type { H3Event } from 'h3';

/** Guards /api/bot/* routes: the bot sends `Authorization: Bearer <NUXT_BOT_API_KEY>`. */
export function requireBot(event: H3Event) {
  const { botApiKey } = useRuntimeConfig(event);
  const header = getHeader(event, 'authorization') ?? '';

  if (!botApiKey || header !== `Bearer ${botApiKey}`) {
    throw createError({ statusCode: 401, message: 'Invalid bot API key' });
  }
}
