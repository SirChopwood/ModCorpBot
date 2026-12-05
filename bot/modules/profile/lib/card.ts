import type { User } from 'discord.js';
import { api, build, siteUrl, __ } from '../../../src/sdk.ts';

export interface Profile {
  user: {
    id: string;
    displayName: string;
    avatar: string | null;
    discordId: string | null;
    since: string;
  };
  team: {
    competition: string;
    name: string;
    colour: number;
    imageSmall: string | null;
  } | null;
  competitions: { competitionId: number; name: string; status: string; points: number }[];
  achievements: { id: number; name: string; description: string; icon: string | null }[];
  items: { id: number; name: string; rarity: string; qty: number; icon: string | null }[];
  eventsPlayed: number;
}

const RARITY: Record<string, () => string> = {
  common: () => __('Common'),
  uncommon: () => __('Uncommon'),
  rare: () => __('Rare'),
  epic: () => __('Epic'),
  legendary: () => __('Legendary'),
};

const SHOWN_POINTS = 3;
const SHOWN_ACHIEVEMENTS = 5;
const SHOWN_ITEMS = 6;

/** Emoji icons go in front of the name; image icons (links) are left out of the text. */
const emoji = (icon: string | null) => (icon && !icon.startsWith('http') ? `${icon} ` : '');

function itemLabel(item: Profile['items'][number]) {
  const rarity = RARITY[item.rarity]?.();
  const qty = item.qty > 1 ? ` ×${item.qty}` : '';
  const suffix = rarity ? ` (${rarity})` : '';
  return `${emoji(item.icon)}${item.name}${qty}${suffix}`;
}

export async function profileCard(target: User, guildId: string | null) {
  const query = guildId ? `?guild=${guildId}` : '';
  const { profile } = await api.get<{ profile: Profile | null }>(`/profiles/${target.id}${query}`);
  const name = profile?.user.displayName ?? target.displayName;

  if (!profile) {
    return build('card', {
      title: name,
      body: __('No profile yet. Join a team or take part in an event to start one.'),
      thumbnail: target.displayAvatarURL({ size: 256 }),
    });
  }

  const fields = [];

  if (profile.team) {
    fields.push({ name: __('Team'), value: `${profile.team.name} (${profile.team.competition})` });
  }

  if (profile.competitions.length) {
    const points = profile.competitions
      .slice(0, SHOWN_POINTS)
      .map((c) => `${c.name}: **${c.points}**`)
      .join('\n');
    fields.push({ name: __('Points'), value: points });
  }

  if (profile.achievements.length) {
    const shown = profile.achievements
      .slice(0, SHOWN_ACHIEVEMENTS)
      .map((a) => `${emoji(a.icon)}${a.name}`)
      .join(', ');

    const hidden = profile.achievements.length - SHOWN_ACHIEVEMENTS;
    const more = hidden > 0 ? ` ${__('and %1 more', String(hidden))}` : '';

    fields.push({ name: __('Achievements'), value: shown + more });
  }

  if (profile.items.length) {
    const shown = profile.items
      .slice(0, SHOWN_ITEMS)
      .map(itemLabel)
      .join(', ');
    fields.push({ name: __('Collection'), value: shown });
  }

  return build('card', {
    title: name,
    body: __('%1 events played', String(profile.eventsPlayed)),
    thumbnail: profile.user.avatar ?? target.displayAvatarURL({ size: 256 }),
    colour: profile.team?.colour,
    fields,
    buttons: [{ label: __('Full profile'), url: siteUrl(`/profile/${profile.user.id}`) }],
  });
}
