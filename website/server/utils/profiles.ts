import type { H3Event } from 'h3';
import { and, desc, eq, sql } from 'drizzle-orm';

interface ProfileTeam {
  competitionId: number;
  competition: string;
  teamId: number;
  name: string;
  colour: number;
  imageSmall: string | null;
}

/** Everything shown on a profile: the /profile card in Discord and the public page share this. */
export async function buildProfile(event: H3Event, db: DB, user: typeof schema.users.$inferSelect, guildId?: string) {
  const competitionPoints = await db
    .select({
      competitionId: schema.competitions.id,
      name: schema.competitions.name,
      status: schema.competitions.status,
      guildId: schema.competitions.guildId,
      points: sql<number>`sum(${schema.pointLedger.amount})`,
      teamName: schema.teams.name,
      teamColour: schema.teams.colour,
      teamImageSmall: schema.teams.imageSmall,
    })
    .from(schema.pointLedger)
    .innerJoin(schema.competitions, eq(schema.competitions.id, schema.pointLedger.competitionId))
    // The team the user is in for that competition. Left joins, so points still show without one.
    .leftJoin(schema.teamMembers, and(
      eq(schema.teamMembers.competitionId, schema.competitions.id),
      eq(schema.teamMembers.userId, user.id),
    ))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.teamMembers.teamId))
    .where(eq(schema.pointLedger.userId, user.id))
    .groupBy(schema.competitions.id)
    .orderBy(desc(schema.competitions.id))
    .limit(10);

  // The user's team in this server's active competition, if any.
  let team: ProfileTeam | null = null;

  if (guildId) {
    const competition = await activeCompetition(db, guildId);
    const member = competition && await membership(db, competition.id, user.id);

    if (competition && member) {
      const t = await db.query.teams.findFirst({ where: eq(schema.teams.id, member.teamId) });

      if (t) {
        team = {
          competitionId: competition.id,
          competition: competition.name,
          teamId: t.id,
          name: t.name,
          colour: t.colour,
          imageSmall: uploadUrl(event, t.imageSmall),
        };
      }
    }
  }

  const achievements = await db
    .select({
      id: schema.achievements.id,
      name: schema.achievements.name,
      description: schema.achievements.description,
      icon: schema.achievements.icon,
      grantedAt: schema.userAchievements.grantedAt,
    })
    .from(schema.userAchievements)
    .innerJoin(schema.achievements, eq(schema.achievements.id, schema.userAchievements.achievementId))
    .where(eq(schema.userAchievements.userId, user.id))
    .orderBy(desc(schema.userAchievements.grantedAt));

  const items = await db
    .select({
      id: schema.items.id,
      name: schema.items.name,
      description: schema.items.description,
      icon: schema.items.icon,
      rarity: schema.items.rarity,
      qty: schema.userItems.qty,
    })
    .from(schema.userItems)
    .innerJoin(schema.items, eq(schema.items.id, schema.userItems.itemId))
    .where(eq(schema.userItems.userId, user.id));

  const [events] = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.participation)
    .where(and(eq(schema.participation.userId, user.id), eq(schema.participation.kind, 'event')));

  // An icon without '/' is used as it is; otherwise it is an uploaded file's key.
  const iconOrUrl = (icon: string | null) => (icon && !icon.includes('/') ? icon : uploadUrl(event, icon));

  return {
    user: {
      id: user.id,
      displayName: user.displayName,
      avatar: user.avatar,
      discordId: user.discordId,
      twitchLogin: user.twitchLogin,
      since: user.createdAt,
    },
    team,
    competitions: competitionPoints.map(({ teamName, teamColour, teamImageSmall, ...c }) => ({
      ...c,
      points: Number(c.points),
      team: teamName === null ? null : {
        name: teamName,
        colour: teamColour ?? 0, // never null when the team exists; the left join only types it that way
        imageSmall: uploadUrl(event, teamImageSmall),
      },
    })),
    achievements: achievements.map((a) => ({ ...a, icon: iconOrUrl(a.icon) })),
    items: items.map((i) => ({ ...i, icon: iconOrUrl(i.icon) })),
    eventsPlayed: Number(events?.n ?? 0),
  };
}

export async function grantAchievement(db: DB, userId: string, achievementId: number, by: string | null) {
  const a = await db.query.achievements.findFirst({ where: eq(schema.achievements.id, achievementId) });
  if (!a) throw createError({ statusCode: 404, message: 'Achievement not found' });

  const inserted = await db.insert(schema.userAchievements)
    .values({ userId, achievementId, grantedBy: by })
    .onConflictDoNothing()
    .returning();

  return { achievement: a, alreadyHad: !inserted.length };
}

export async function revokeAchievement(db: DB, userId: string, achievementId: number) {
  const removed = await db.delete(schema.userAchievements)
    .where(and(
      eq(schema.userAchievements.userId, userId),
      eq(schema.userAchievements.achievementId, achievementId),
    ))
    .returning();

  return { removed: removed.length > 0 };
}

/** Adds (or with a negative qty removes) copies of an item. Reaching zero deletes the row. */
export async function changeItem(db: DB, userId: string, itemId: number, qty: number) {
  if (!Number.isInteger(qty) || qty === 0) {
    throw createError({ statusCode: 400, message: 'Quantity must be a whole number other than 0' });
  }

  const item = await db.query.items.findFirst({ where: eq(schema.items.id, itemId) });
  if (!item) throw createError({ statusCode: 404, message: 'Item not found' });

  const where = and(eq(schema.userItems.userId, userId), eq(schema.userItems.itemId, itemId));
  const owned = await db.query.userItems.findFirst({ where });

  const current = owned?.qty ?? 0;
  const next = Math.max(0, current + qty);

  if (next === 0) {
    await db.delete(schema.userItems).where(where);
  } else {
    await db.insert(schema.userItems)
      .values({ userId, itemId, qty: next })
      .onConflictDoUpdate({
        target: [schema.userItems.userId, schema.userItems.itemId],
        set: { qty: next },
      });
  }

  return { item, qty: next };
}
