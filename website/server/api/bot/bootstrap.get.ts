import { eq } from 'drizzle-orm';

/** Everything the bot needs at startup: per-server settings, permission rules and user groups. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);

  const [revision, guildRows, moduleRows, rules, groups, members] = await Promise.all([
    getRevision(db),
    db.select().from(schema.guilds).where(eq(schema.guilds.present, true)),
    db.select().from(schema.guildModules),
    db.select().from(schema.permissions),
    db.select().from(schema.userGroups),
    db.select({ groupId: schema.userGroupMembers.groupId, discordId: schema.users.discordId, twitchId: schema.users.twitchId })
      .from(schema.userGroupMembers)
      .innerJoin(schema.users, eq(schema.users.id, schema.userGroupMembers.userId)),
  ]);

  return {
    revision,
    guilds: guildRows.map((g) => ({
      id: g.id,
      name: g.name,
      textPack: g.textPack,
      modules: Object.fromEntries(moduleRows.filter((m) => m.guildId === g.id).map((m) => [m.module, { enabled: m.enabled, settings: m.settings }])),
    })),
    permissions: rules.map((r) => ({ guildId: r.guildId, key: r.key, targetType: r.targetType, targetId: r.targetId })),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      discordIds: members.filter((m) => m.groupId === g.id && m.discordId).map((m) => m.discordId!),
      twitchIds: members.filter((m) => m.groupId === g.id && m.twitchId).map((m) => m.twitchId!),
    })),
  };
});
