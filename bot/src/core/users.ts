import type { GuildMember, APIInteractionGuildMember, User } from 'discord.js';
import { env } from './env.ts';

/** How the website expects a Discord user in request bodies. Creates their profile on first sight. */
export function userRef(user: User, member?: GuildMember | APIInteractionGuildMember | null) {
  // A server nickname wins over the global display name, which wins over the username.
  const memberName = member && 'displayName' in member ? member.displayName : null;
  const displayName = memberName ?? user.displayName ?? user.username;

  return {
    discordId: user.id,
    username: user.username,
    displayName,
    avatar: user.displayAvatarURL({ size: 256 }),
  };
}

/** A link to a page on the website, such as siteUrl('/profile/123'). */
export function siteUrl(path: string) {
  return `${env.apiUrl}${path}`;
}
