import type { H3Event } from 'h3';
import type { User } from '#auth-utils';
import { eq } from 'drizzle-orm';

type Row = typeof schema.users.$inferSelect;

export interface ProviderProfile {
  provider: 'discord' | 'twitch';
  providerId: string;
  login: string;
  displayName: string;
  avatar: string | null;
}

export function toSessionUser(row: Row): User {
  return {
    id: row.id,
    displayName: row.displayName,
    avatar: row.avatar,
    discordId: row.discordId,
    twitchId: row.twitchId,
    twitchLogin: row.twitchLogin,
  };
}

/**
 * Signs in with Discord or Twitch. If someone is already signed in, the new account links to them,
 * so one person has one user row with both accounts. Otherwise the existing row for that account is used,
 * or a new one is created.
 */
export async function signIn(event: H3Event, profile: ProviderProfile): Promise<Row> {
  const db = useDB(event);
  const isDiscord = profile.provider === 'discord';

  const idColumn = isDiscord ? schema.users.discordId : schema.users.twitchId;
  const fields = isDiscord
    ? { discordId: profile.providerId, discordUsername: profile.login }
    : { twitchId: profile.providerId, twitchLogin: profile.login };

  const session = await getUserSession(event);
  const owner = await db.query.users.findFirst({ where: eq(idColumn, profile.providerId) });

  if (session.user) {
    const current = await db.query.users.findFirst({ where: eq(schema.users.id, session.user.id) });

    if (current) {
      // The account belonged to another row: move it to the signed-in person.
      if (owner && owner.id !== current.id) {
        const unlinked = isDiscord
          ? { discordId: null, discordUsername: null }
          : { twitchId: null, twitchLogin: null };

        await db.update(schema.users)
          .set(unlinked)
          .where(eq(schema.users.id, owner.id));
      }

      const [row] = await db.update(schema.users)
        .set({ ...fields, avatar: current.avatar ?? profile.avatar })
        .where(eq(schema.users.id, current.id))
        .returning();
      return row!;
    }
  }

  if (owner) {
    const [row] = await db.update(schema.users)
      .set({ ...fields, displayName: profile.displayName, avatar: profile.avatar })
      .where(eq(schema.users.id, owner.id))
      .returning();
    return row!;
  }

  const [row] = await db.insert(schema.users)
    .values({ ...fields, displayName: profile.displayName, avatar: profile.avatar })
    .returning();
  return row!;
}
