interface AchievementBody {
  user: unknown;
  achievementId: number;
  revoke?: boolean;
  by?: string;
  guildId?: string;
}

/** Grant (or with revoke: true, take away) an achievement. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = await readBody<AchievementBody>(event);

  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const achievementId = Number(body.achievementId);
  const actor = body.by ?? 'bot';

  if (body.revoke) {
    const result = await revokeAchievement(db, user.id, achievementId);
    await audit(db, actor, 'achievement.revoke', body.guildId, { user: user.id, achievementId });
    return result;
  }

  const result = await grantAchievement(db, user.id, achievementId, body.by ?? null);
  if (!result.alreadyHad) {
    await audit(db, actor, 'achievement.grant', body.guildId, { user: user.id, achievementId });
  }

  return result;
});
