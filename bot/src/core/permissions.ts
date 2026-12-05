import { GuildMember, PermissionFlagsBits, type APIInteractionGuildMember } from 'discord.js';
import { env } from './env.ts';
import { config } from './state.ts';

/** True if a rule key covers the requested key: exact match, 'module.*', or '*'. */
export function keyMatches(ruleKey: string, key: string) {
  if (ruleKey === key || ruleKey === '*') return true;
  if (ruleKey.endsWith('.*')) return key.startsWith(ruleKey.slice(0, -1));

  return false;
}

export interface Actor {
  userId: string;
  guildId: string | null;
  member?: GuildMember | APIInteractionGuildMember | null;
}

function memberRoleIds(member: Actor['member']): string[] {
  if (!member) return [];
  if (member instanceof GuildMember) return [...member.roles.cache.keys()];

  return member.roles;
}

function isAdministrator(member: Actor['member']) {
  if (!member) return false;
  if (member instanceof GuildMember) return member.permissions.has(PermissionFlagsBits.Administrator);

  // Raw API members carry their permissions as a bitfield string.
  const admin = PermissionFlagsBits.Administrator;
  return (BigInt(member.permissions) & admin) === admin;
}

export function isOwner(userId: string) {
  return env.ownerIds.has(userId);
}

/**
 * The one permission check. No key means everyone may use it.
 * Owners (OWNER_IDS) and server administrators always pass, so a new server is never locked out.
 * Otherwise a rule for this server must match the key and one of: the user, one of their roles, or a group they are in.
 */
export function hasPermission(actor: Actor, key: string | undefined): boolean {
  if (!key) return true;
  if (isOwner(actor.userId)) return true;
  if (!actor.guildId) return false;
  if (isAdministrator(actor.member)) return true;

  const roles = new Set(memberRoleIds(actor.member));

  const groupIds = config.data.groups
    .filter((g) => g.discordIds.includes(actor.userId))
    .map((g) => g.id);
  const groups = new Set(groupIds);

  return config.data.permissions.some((rule) => {
    if (rule.guildId !== actor.guildId || !keyMatches(rule.key, key)) return false;

    switch (rule.targetType) {
      case 'user':
        return rule.targetId === actor.userId;
      case 'role':
        return roles.has(rule.targetId);
      case 'group':
        return groups.has(rule.targetId);
      default:
        return false;
    }
  });
}
