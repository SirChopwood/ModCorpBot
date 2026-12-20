import { eq } from 'drizzle-orm';

/** How the bot describes a Discord user in request bodies. */
export interface DiscordUserRef {
  discordId: string;
  username: string;
  displayName?: string;
  avatar?: string | null;
}

export function readDiscordUser(value: unknown): DiscordUserRef {
  const u = value as Partial<DiscordUserRef> | undefined;

  if (!u?.discordId || !/^\d{5,25}$/.test(u.discordId) || !u.username) {
    throw createError({ statusCode: 400, message: 'Expected user: { discordId, username }' });
  }

  return {
    discordId: u.discordId,
    username: u.username,
    displayName: u.displayName,
    avatar: u.avatar ?? null,
  };
}

/**
 * The user row for a Discord account, created on first sight. People who play in Discord
 * get a profile even if they never sign in to the website; signing in later links to this row.
 */
export async function ensureDiscordUser(db: DB, ref: DiscordUserRef) {
  const existing = await db.query.users.findFirst({ where: eq(schema.users.discordId, ref.discordId) });

  if (existing) {
    const usernameChanged = existing.discordUsername !== ref.username;
    const avatarChanged = ref.avatar && existing.avatar !== ref.avatar;

    if (!usernameChanged && !avatarChanged) return existing;

    // Imported people have no username until Discord tells us who they are; their name may be a placeholder.
    const imported = existing.discordUsername === null;

    const [updated] = await db.update(schema.users)
      .set({
        discordUsername: ref.username,
        displayName: imported ? ref.displayName ?? ref.username : existing.displayName,
        avatar: ref.avatar ?? existing.avatar,
      })
      .where(eq(schema.users.id, existing.id))
      .returning();

    return updated ?? existing;
  }

  const [row] = await db.insert(schema.users)
    .values({
      discordId: ref.discordId,
      discordUsername: ref.username,
      displayName: ref.displayName ?? ref.username,
      avatar: ref.avatar ?? null,
    })
    .returning();

  return row!;
}

export async function findUserByDiscordId(db: DB, discordId: string) {
  return db.query.users.findFirst({ where: eq(schema.users.discordId, discordId) });
}
