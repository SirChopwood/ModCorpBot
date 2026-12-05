import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  type MessageActionRowComponentBuilder,
} from 'discord.js';
import { build, __ } from '../../../src/sdk.ts';
import type { RoundResults } from './client.ts';
import { CHARACTERISTICS, type Modifiers, type RaidClassSnapshot, type RaidOption, type RaidSnapshot } from './types.ts';

/** Messages the raid posts. Everything here is public unless its name says "private". */

type Container = ReturnType<typeof build>;

export interface TeamInfo {
  id: number;
  name: string;
  colour: number;
}

const RAID_COLOUR = 0x9b59b6;

/** Discord's limits: 100 characters for a select option's label and description, 80 for a button label. */
const OPTION_TEXT_MAX = 100;
const BUTTON_LABEL_MAX = 80;

const unix = (ms: number) => Math.floor(ms / 1000);

const CHARACTERISTIC_NAMES: Record<string, () => string> = {
  universal: () => __('Universal'),
  strength: () => __('Strength'),
  agility: () => __('Agility'),
  intelligence: () => __('Intelligence'),
  luck: () => __('Luck'),
  perception: () => __('Perception'),
};

export const characteristicName = (key: string) => CHARACTERISTIC_NAMES[key]?.() ?? key;

/**
 * Discord rejects a whole message over one bad emoji, so only pass on a single unicode emoji
 * or a custom emoji written as <:name:id>.
 */
function safeEmoji(emoji: string) {
  const custom = /^<a?:\w{2,32}:\d{17,20}>$/;
  const unicode = /^\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic})*️?$/u;
  return custom.test(emoji) || unicode.test(emoji) ? emoji : undefined;
}

/** A modifier with its sign: "+3", "-1", "+0". */
function signed(n: number) {
  return n >= 0 ? `+${n}` : String(n);
}

/** "Strength +3 · Agility +1 · Universal +1", skipping zeros. */
export function modifierSummary(modifiers: Modifiers) {
  const keys = ['universal', ...CHARACTERISTICS] as const;

  const parts = keys
    .filter((k) => modifiers[k] !== 0)
    .map((k) => `${characteristicName(k)} ${signed(modifiers[k])}`);

  return parts.length ? parts.join(' · ') : __('No modifiers');
}

/** Adds one component on its own row. */
function addRow(c: Container, component: MessageActionRowComponentBuilder) {
  c.addActionRowComponents(new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(component));
}

// ───────────── Start ─────────────

/**
 * The raid intro with a "Pick class" button. The button stays all raid, so late players can join;
 * it opens the private class picker.
 */
export function introView(raidId: number, snapshot: RaidSnapshot, classesClose: number, colour?: number) {
  const body = [
    snapshot.data.intro,
    __('Pick your class below. The first encounter begins %1.', `<t:${unix(classesClose)}:R>`),
  ].filter(Boolean).join('\n\n');

  const c = build('board', { title: `⚔️ ${snapshot.name}`, body, colour: colour ?? RAID_COLOUR });

  const button = new ButtonBuilder()
    .setCustomId(`raids:pick:${raidId}`)
    .setLabel(__('Pick class'))
    .setEmoji('🛡️')
    .setStyle(ButtonStyle.Primary);

  addRow(c, button);
  return c;
}

// ───────────── Class picker (private) ─────────────

/**
 * The private class picker: a menu to browse the classes, and once one is highlighted, a card
 * with its picture, description and stats, and a button to confirm it.
 * `chosen` marks the class the player has confirmed, so its button shows as done.
 */
export function classPickerPrivate(raidId: number, classes: RaidClassSnapshot[], selectedId?: number, chosenId?: number) {
  const header = build('board', {
    title: __('Class selection'),
    body: __('Browse the classes in the menu, then confirm the one you want with its button.'),
    colour: RAID_COLOUR,
  });

  addRow(header, classMenu(raidId, classes, selectedId));

  const selected = classes.find((c) => c.id === selectedId);
  if (!selected) return [header];

  return [header, classCard(raidId, selected, selected.id === chosenId)];
}

/** The menu listing the classes (Discord shows at most 25), with the previewed one selected. */
function classMenu(raidId: number, classes: RaidClassSnapshot[], selectedId?: number) {
  const options = classes.slice(0, 25).map((cls) => {
    const description = cls.description || modifierSummary(cls.modifiers);

    const option = new StringSelectMenuOptionBuilder()
      .setLabel(cls.name.slice(0, OPTION_TEXT_MAX))
      .setValue(String(cls.id))
      .setDescription(description.slice(0, OPTION_TEXT_MAX))
      .setDefault(cls.id === selectedId);

    const emoji = safeEmoji(cls.icon);
    if (emoji) option.setEmoji(emoji);
    return option;
  });

  return new StringSelectMenuBuilder()
    .setCustomId(`raids:class:${raidId}`)
    .setPlaceholder(__('Choose a class to preview'))
    .addOptions(options);
}

/** One class: picture, name and description, then its stats beside the confirm button. */
function classCard(raidId: number, cls: RaidClassSnapshot, chosen: boolean) {
  // The emoji stands in for the picture when there is none.
  const icon = safeEmoji(cls.icon);
  const prefix = icon && !cls.image ? `${icon} ` : '';
  const heading = `## ${prefix}${cls.name}\n${cls.description}`;

  const statLines = (['universal', ...CHARACTERISTICS] as const)
    .map((k) => `${characteristicName(k)}: **${signed(cls.modifiers[k])}**`);
  const stats = [`### ${__('Stats')}`, ...statLines].join('\n');

  const label = chosen ? __('Chosen: %1', cls.name) : __('Confirm: %1', cls.name);

  const confirm = new ButtonBuilder()
    .setCustomId(`raids:confirm:${raidId}:${cls.id}`)
    .setLabel(label.slice(0, BUTTON_LABEL_MAX))
    .setStyle(chosen ? ButtonStyle.Success : ButtonStyle.Secondary)
    .setDisabled(chosen);

  const card = new ContainerBuilder().setAccentColor(cls.colour);

  if (cls.image) {
    card.addSectionComponents((s) => s
      .addTextDisplayComponents((t) => t.setContent(heading))
      .setThumbnailAccessory((th) => th.setURL(cls.image!)));
  } else {
    card.addTextDisplayComponents((t) => t.setContent(heading));
  }

  card.addSectionComponents((s) => s
    .addTextDisplayComponents((t) => t.setContent(stats))
    .setButtonAccessory(confirm));

  return card;
}

// ───────────── Encounters and rounds ─────────────

/** An encounter's title and intro, with "Encounter 2 of 4" underneath. */
export function encounterView(title: string, intro: string, number: number, total: number, colour?: number) {
  return build('board', {
    title,
    body: intro,
    footer: __('Encounter %1 of %2', String(number), String(total)),
    colour: colour ?? RAID_COLOUR,
  });
}

/** What an action involves, under its name in the menu: certain, or a check and its difficulty. */
function optionDescription(option: RaidOption) {
  if (option.kind === 'pass') return __('Certain success');
  if (option.kind === 'fail') return __('Certain failure');
  // A Universal check has no characteristic to name, as in v1.
  if (option.characteristic === 'universal') return __('Difficulty %1', String(option.difficulty));
  return __('%1 check · difficulty %2', characteristicName(option.characteristic), String(option.difficulty));
}

/** The round's opening text with each player's private choice menu. */
export function roundView(
  raidId: number,
  encounter: number,
  round: number,
  name: string,
  opening: string,
  options: RaidOption[],
  closes: number,
  colour?: number,
) {
  const howTo = __('Choose your action. Only you see what you pick. Closes %1.', `<t:${unix(closes)}:R>`);

  const c = build('board', {
    title: name,
    body: `${opening}\n\n${howTo}`,
    colour: colour ?? RAID_COLOUR,
  });

  const menuOptions = options.slice(0, 25).map((o, i) => {
    const option = new StringSelectMenuOptionBuilder()
      .setLabel(o.label.slice(0, OPTION_TEXT_MAX))
      .setValue(String(i))
      .setDescription(optionDescription(o).slice(0, OPTION_TEXT_MAX));

    const emoji = safeEmoji(o.emoji);
    if (emoji) option.setEmoji(emoji);
    return option;
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId(`raids:choice:${raidId}:${encounter}:${round}`)
    .setPlaceholder(__('Choose your action'))
    .addOptions(menuOptions);

  addRow(c, menu);
  return c;
}

/** The same round message once choices have closed: no menu. */
export function roundClosedView(name: string, opening: string, colour?: number) {
  return build('board', {
    title: name,
    body: `${opening}\n\n-# ${__('Choices are closed.')}`,
    colour: colour ?? RAID_COLOUR,
  });
}

/** The private confirmation of a player's choice: the option's own text, or "You chose X". */
export function choiceMadePrivate(option: RaidOption) {
  const body = option.selection || __('You chose **%1**.', option.label);
  return build('info', { body: `${body}\n-# ${__('You can change your mind until the round closes.')}` });
}

/** A plain story message, such as a round's pre-result text or an encounter's ending. */
export function textView(body: string, colour?: number) {
  return build('board', { body, colour: colour ?? RAID_COLOUR });
}

/** The post-result text and every team's passes and fails, shown openly, with a button to see your own roll. */
export function roundResultsView(
  raidId: number,
  encounter: number,
  round: number,
  postResult: string,
  results: RoundResults,
  teams: TeamInfo[],
  colour?: number,
) {
  const lines = teams.map((t) => {
    const r = results.teams[t.id] ?? { passes: 0, fails: 0 };
    return __('%1: %2 passed · %3 failed', `**${t.name}**`, String(r.passes), String(r.fails));
  });

  const c = build('board', {
    body: postResult,
    fields: [{ name: __('Results'), value: lines.join('\n') || __('Nobody acted this round.') }],
    colour: colour ?? RAID_COLOUR,
  });

  const button = new ButtonBuilder()
    .setCustomId(`raids:result:${raidId}:${encounter}:${round}`)
    .setLabel(__('My result'))
    .setStyle(ButtonStyle.Secondary);

  addRow(c, button);
  return c;
}

/** A player's own result: their roll against the difficulty, then the option's pass or fail text. */
export function resultPrivate(option: RaidOption, roll: number | null, total: number | null, passed: boolean) {
  const outcome = passed ? __('✅ Success!') : __('❌ Failed.');

  const check = option.kind === 'check' && roll !== null && total !== null
    ? __('You rolled %1 (total %2) against difficulty %3.', String(roll), String(total), String(option.difficulty))
    : '';

  const story = passed ? option.pass : option.fail;

  return build(passed ? 'success' : 'error', {
    title: outcome,
    body: [check, story].filter(Boolean).join('\n\n'),
  });
}

// ───────────── End ─────────────

/** The raid's ending for one channel: the story, this team's points (in a team channel) and the overall passes. */
export function endView(ending: string, earned: number | null, teamName: string | null, totalPasses: number, colour?: number) {
  const lines = [ending];

  if (teamName !== null && earned !== null) {
    lines.push(__('%1 earned **%2** points in this raid.', teamName, String(earned)));
  }

  lines.push(`-# ${__('%1 successful actions across all teams.', String(totalPasses))}`);

  const body = lines.filter(Boolean).join('\n\n');
  return build('board', { title: __('Raid complete'), body, colour: colour ?? RAID_COLOUR });
}

/** Replaces a round's menu, or is posted, when the raid is cancelled. */
export function cancelledView(name: string) {
  return build('info', { title: name, body: __('This raid was cancelled.') });
}
