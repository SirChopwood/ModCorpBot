import type { H3Event } from 'h3';
import type { User } from '#auth-utils';
import { and, eq } from 'drizzle-orm';

const DISCORD_API = 'https://discord.com/api/v10';
const CACHE_TTL = 300; // seconds
const ADMINISTRATOR = BigInt(8);

/** Same matching as the bot: exact key, 'module.*', or '*'. */
export function keyMatches(ruleKey: string, key: string) {
  if (ruleKey === key || ruleKey === '*') return true;
  if (ruleKey.endsWith('.*')) return key.startsWith(ruleKey.slice(0, -1));

  return false;
}

/** GET from the Discord API as the bot, cached in KV. Returns null on 404. */
async function discordGet<T>(event: H3Event, path: string): Promise<T | null> {
  const { discordBotToken } = useRuntimeConfig(event);
  const kv = cloudflareEnv(event).CACHE;
  const cacheKey = `discord:${path}`;

  const cached = await kv.get<T>(cacheKey, 'json');
  if (cached) return cached;

  const res = await fetch(`${DISCORD_API}${path}`, {
    headers: { authorization: `Bot ${discordBotToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw createError({ statusCode: 502, message: `Discord API ${res.status}` });

  const data = (await res.json()) as T;
  await kv.put(cacheKey, JSON.stringify(data), { expirationTtl: CACHE_TTL });

  return data;
}

interface GuildInfo {
  owner_id: string;
  roles: Array<{ id: string; permissions: string }>;
}

interface MemberInfo {
  roles: string[];
}

export function isOwner(event: H3Event, user: User) {
  const owners = useRuntimeConfig(event).ownerDiscordIds
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);

  return !!user.discordId && owners.includes(user.discordId);
}

/**
 * The website's permission check, matching the bot's: owners and server administrators pass,
 * otherwise a rule in this server must match the key and the user, one of their Discord roles, or a group they are in.
 */
export async function hasPermission(event: H3Event, user: User, guildId: string, key: string): Promise<boolean> {
  if (isOwner(event, user)) return true;
  if (!user.discordId) return false;

  const [guild, member] = await Promise.all([
    discordGet<GuildInfo>(event, `/guilds/${guildId}`),
    discordGet<MemberInfo>(event, `/guilds/${guildId}/members/${user.discordId}`),
  ]);
  if (!guild || !member) return false;
  if (guild.owner_id === user.discordId) return true;

  const memberRoles = new Set([...member.roles, guildId]); // @everyone has the guild's ID

  const admin = guild.roles.some((r) => {
    if (!memberRoles.has(r.id)) return false;

    return (BigInt(r.permissions) & ADMINISTRATOR) === ADMINISTRATOR;
  });
  if (admin) return true;

  const db = useDB(event);

  const rules = await db
    .select()
    .from(schema.permissions)
    .where(eq(schema.permissions.guildId, guildId));

  const groups = await db
    .select({ id: schema.userGroupMembers.groupId })
    .from(schema.userGroupMembers)
    .where(eq(schema.userGroupMembers.userId, user.id));
  const groupIds = new Set(groups.map((g) => g.id));

  return rules.some((rule) => {
    if (!keyMatches(rule.key, key)) return false;

    if (rule.targetType === 'user') return rule.targetId === user.discordId;
    if (rule.targetType === 'role') return memberRoles.has(rule.targetId);
    if (rule.targetType === 'group') return groupIds.has(rule.targetId);

    return false;
  });
}

/** Throws 403 unless the signed-in user holds the key in this server. Returns the user. */
export async function requirePermission(event: H3Event, guildId: string, key: string) {
  const { user } = await requireUserSession(event);

  if (!(await hasPermission(event, user, guildId, key))) {
    throw createError({ statusCode: 403, message: `You need the ${key} permission in this server` });
  }

  return user;
}

/** Discord roles of a server, for the permission editor's role picker. */
export async function guildRoles(event: H3Event, guildId: string) {
  const roles = await discordGet<Array<{ id: string; name: string; position: number }>>(event, `/guilds/${guildId}/roles`);

  return (roles ?? [])
    .sort((a, b) => b.position - a.position)
    .map((r) => ({ id: r.id, name: r.name }));
}

export async function isGroupManager(event: H3Event, user: User, groupId: string) {
  if (isOwner(event, user)) return true;

  const row = await useDB(event).query.userGroupMembers.findFirst({
    where: and(
      eq(schema.userGroupMembers.groupId, groupId),
      eq(schema.userGroupMembers.userId, user.id),
    ),
  });

  return row?.role === 'manager';
}
