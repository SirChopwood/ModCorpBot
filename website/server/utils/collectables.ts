import type { H3Event } from 'h3';
import { eq } from 'drizzle-orm';

/**
 * Achievements and items are global (a profile follows the person across servers), but they are
 * managed from a server's admin page, so the profile.manage permission in that server is required.
 */

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;

export function collectableTable(kind: string) {
  if (kind === 'achievements') {
    return {
      table: schema.achievements,
      owned: schema.userAchievements,
      ownedKey: schema.userAchievements.achievementId,
    };
  }

  if (kind === 'items') {
    return {
      table: schema.items,
      owned: schema.userItems,
      ownedKey: schema.userItems.itemId,
    };
  }

  throw createError({ statusCode: 404 });
}

export function cleanCollectable(kind: string, body: Record<string, unknown>, partial: boolean) {
  const out: Record<string, unknown> = {};

  if (body.name !== undefined || !partial) {
    const name = String(body.name ?? '').trim();
    if (!name) throw createError({ statusCode: 400, message: 'Give it a name' });

    out.name = name.slice(0, 80);
  }

  if (body.description !== undefined) out.description = String(body.description).slice(0, 300);
  if (body.icon !== undefined) out.icon = body.icon ? String(body.icon).slice(0, 200) : null;

  if (kind === 'items' && body.rarity !== undefined) {
    if (!RARITIES.includes(body.rarity as never)) throw createError({ statusCode: 400, message: 'Unknown rarity' });

    out.rarity = body.rarity;
  }

  return out;
}

export async function requireProfileManager(event: H3Event) {
  const guildId = String(getQuery(event).guild ?? '');
  if (!guildId) throw createError({ statusCode: 400, message: 'Missing guild' });

  const user = await requirePermission(event, guildId, PROFILE_MANAGE);

  return { user, guildId, db: useDB(event) };
}

/** An icon containing '/' is an uploaded file's key; anything else is shown as it is. */
export function withIconUrl<T extends { icon: string | null }>(event: H3Event, row: T) {
  const iconUrl = row.icon?.includes('/') ? uploadUrl(event, row.icon) : null;

  return { ...row, iconUrl };
}

export { eq };
