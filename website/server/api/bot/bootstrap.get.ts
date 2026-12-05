import { eq } from 'drizzle-orm';

/** Everything the bot needs at startup: per-server settings, permission rules and user groups. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);

  const memberColumns = {
    groupId: schema.userGroupMembers.groupId,
    discordId: schema.users.discordId,
    twitchId: schema.users.twitchId,
  };

  const [revision, guildRows, moduleRows, rules, groups, members] = await Promise.all([
    getRevision(db),
    db.select().from(schema.guilds).where(eq(schema.guilds.present, true)),
    db.select().from(schema.guildModules),
    db.select().from(schema.permissions),
    db.select().from(schema.userGroups),
    db.select(memberColumns)
      .from(schema.userGroupMembers)
      .innerJoin(schema.users, eq(schema.users.id, schema.userGroupMembers.userId)),
  ]);

  /** A server's module states, keyed by module name. */
  const modulesFor = (guildId: string) => Object.fromEntries(
    moduleRows
      .filter((m) => m.guildId === guildId)
      .map((m) => [m.module, { enabled: m.enabled, settings: m.settings }]),
  );

  return {
    revision,
    guilds: guildRows.map((g) => ({
      id: g.id,
      name: g.name,
      textPack: g.textPack,
      modules: modulesFor(g.id),
    })),
    permissions: rules.map((r) => ({
      guildId: r.guildId,
      key: r.key,
      targetType: r.targetType,
      targetId: r.targetId,
    })),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      discordIds: members.filter((m) => m.groupId === g.id && m.discordId).map((m) => m.discordId!),
      twitchIds: members.filter((m) => m.groupId === g.id && m.twitchId).map((m) => m.twitchId!),
    })),
  };
});
