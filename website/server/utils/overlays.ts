import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';

/** Overlay types the link generator offers. Raid and RRM overlays join this list in their blocks. */
export const OVERLAY_TYPES = {
  score: { label: 'Team scores', needsCompetition: true, options: ['layout'] },
  graph: { label: 'Points graph', needsCompetition: true, options: ['minutes'] },
  raid: { label: 'Raid (boss bar, messages, timer)', needsCompetition: true, options: [] },
} as const;

export type OverlayType = keyof typeof OVERLAY_TYPES;

/** A random URL-safe token (base64url without padding). */
export function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const base64 = btoa(String.fromCharCode(...bytes));

  return base64
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function overlayUrl(event: H3Event, link: { type: string; token: string }) {
  return `${getRequestURL(event).origin}/overlay/${link.type}/${link.token}`;
}

/** A link by token, or 404 if it does not exist or was revoked. */
export async function overlayByToken(db: DB, token: string) {
  const link = await db.query.overlayLinks.findFirst({ where: eq(schema.overlayLinks.token, token) });
  if (!link || link.revoked) throw createError({ statusCode: 404, message: 'This overlay link is not valid' });

  return link;
}
