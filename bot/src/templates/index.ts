import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  type MessageActionRowComponentBuilder,
  type RepliableInteraction,
  type SendableChannels,
} from 'discord.js';
import { __ } from '../core/i18n.ts';

/**
 * Generic Components V2 templates for routine replies. Modules call
 *   reply(interaction, 'success', { title: 'Saved', body: 'Your team is ready.' })
 * and never build raw components for simple messages. Edge cases can build their own
 * ContainerBuilder with the helpers at the bottom and pass it to replyRaw().
 */

export const COLOURS = {
  info: 0x5865f2,
  success: 0x57f287,
  error: 0xed4245,
  confirm: 0xfee75c,
  neutral: 0x99aab5,
} as const;

export interface TemplateButton {
  label: string;
  customId?: string;
  url?: string;
  style?: 'primary' | 'secondary' | 'success' | 'danger';
  emoji?: string;
  disabled?: boolean;
}

export interface Field {
  name: string;
  value: string;
}

interface Base {
  title?: string;
  body?: string;
  fields?: Field[];
  buttons?: TemplateButton[];
  footer?: string;
  /** Overrides the template's accent colour, such as a team colour. */
  colour?: number;
}

export interface Templates {
  info: Base;
  success: Base;
  error: Base & { reference?: string };
  confirm: Base & { confirmId: string; cancelId: string; confirmLabel?: string };
  list: Base & { items: string[]; page: number; perPage?: number; pageId: (page: number) => string };
  card: Base & { thumbnail?: string };
  board: Base;
  progress: Base & { value: number; max: number };
}

export type TemplateName = keyof Templates;

/** Accent colour per template, unless the caller passes `colour`. */
const ACCENT: Record<TemplateName, number> = {
  info: COLOURS.info,
  success: COLOURS.success,
  error: COLOURS.error,
  confirm: COLOURS.confirm,
  list: COLOURS.info,
  card: COLOURS.info,
  board: COLOURS.info,
  progress: COLOURS.info,
};

const STYLE = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

// ───────────── Helpers ─────────────

/** One row of up to five buttons. Link buttons take `url`; the rest take a custom ID. */
export function buttonRow(buttons: TemplateButton[]) {
  const row = new ActionRowBuilder<MessageActionRowComponentBuilder>();

  for (const b of buttons.slice(0, 5)) {
    const btn = new ButtonBuilder()
      .setLabel(b.label)
      .setDisabled(b.disabled ?? false);

    if (b.url) {
      btn.setStyle(ButtonStyle.Link).setURL(b.url);
    } else {
      btn.setStyle(STYLE[b.style ?? 'secondary']).setCustomId(b.customId ?? 'core:noop');
    }

    if (b.emoji) btn.setEmoji(b.emoji);

    row.addComponents(btn);
  }

  return row;
}

/**
 * Discord rejects a text block that is empty once trimmed, or over 4000 characters, and fails
 * the whole message. So blank text becomes '' (and is skipped), and long text is cut short.
 */
function fit(text: string, max = 4000) {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;

  // Don't cut an emoji (or other two-part character) in half.
  const cut = trimmed.slice(0, max - 1).replace(/[\uD800-\uDBFF]$/, '');
  return `${cut}…`;
}

function progressBar(value: number, max: number, width = 12) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  const filled = Math.round(ratio * width);

  return `${'▰'.repeat(filled)}${'▱'.repeat(width - filled)} ${Math.round(ratio * 100)}%`;
}

// ───────────── Building ─────────────

/** Builds the container for a template. Exported so modules can tweak it before sending. */
export function build<K extends TemplateName>(name: K, opts: Templates[K]): ContainerBuilder {
  const o = opts as Base & Record<string, unknown>;
  const accent = o.colour ?? ACCENT[name];
  const c = new ContainerBuilder().setAccentColor(accent);

  // Header: an optional "### title" line above the body text.
  const title = o.title ?? (name === 'error' ? __('Something went wrong') : undefined);
  const header = fit([title ? `### ${title}` : '', o.body?.trim() ?? '']
    .filter(Boolean)
    .join('\n'));

  const thumbnail = name === 'card' ? (opts as Templates['card']).thumbnail : undefined;

  if (thumbnail) {
    // A section needs some text, so an empty header becomes a zero-width space.
    c.addSectionComponents((s) => s
      .addTextDisplayComponents((t) => t.setContent(header || '​'))
      .setThumbnailAccessory((th) => th.setURL(thumbnail)));
  } else if (header) {
    c.addTextDisplayComponents((t) => t.setContent(header));
  }

  if (name === 'progress') {
    const p = opts as Templates['progress'];
    c.addTextDisplayComponents((t) => t.setContent(progressBar(p.value, p.max)));
  }

  let buttons = o.buttons ?? [];

  if (name === 'list') {
    const l = opts as Templates['list'];
    const per = l.perPage ?? 10;
    const pages = Math.max(1, Math.ceil(l.items.length / per));
    const page = Math.min(Math.max(l.page, 0), pages - 1);
    const slice = l.items.slice(page * per, page * per + per);

    const text = slice.length ? slice.join('\n') : __('Nothing to show.');
    c.addTextDisplayComponents((t) => t.setContent(text));

    // Paging buttons go in front of any buttons the caller passed.
    if (pages > 1) {
      buttons = [
        { label: __('Previous'), customId: l.pageId(page - 1), disabled: page === 0 },
        { label: `${page + 1} / ${pages}`, customId: 'core:noop', disabled: true },
        { label: __('Next'), customId: l.pageId(page + 1), disabled: page >= pages - 1 },
        ...buttons,
      ];
    }
  }

  if (o.fields?.length) {
    const text = fit(o.fields.map((f) => `**${f.name}**\n${f.value}`).join('\n'));

    c.addSeparatorComponents((s) => s);
    c.addTextDisplayComponents((t) => t.setContent(text));
  }

  if (name === 'confirm') {
    const cf = opts as Templates['confirm'];
    buttons = [
      { label: cf.confirmLabel ?? __('Confirm'), customId: cf.confirmId, style: 'danger' },
      { label: __('Cancel'), customId: cf.cancelId },
      ...buttons,
    ];
  }

  // Errors add their reference code to the footer, so users can pass it on.
  let footer = o.footer;
  const reference = name === 'error' ? (opts as Templates['error']).reference : undefined;
  if (reference) {
    const prefix = o.footer ? `${o.footer} · ` : '';
    footer = `${prefix}${__('Reference')}: \`${reference}\``;
  }

  if (footer?.trim()) c.addTextDisplayComponents((t) => t.setContent(fit(`-# ${footer}`)));

  // Discord allows five buttons per row.
  for (let i = 0; i < buttons.length; i += 5) {
    c.addActionRowComponents(buttonRow(buttons.slice(i, i + 5)));
  }

  return c;
}

export interface SendOptions {
  /**
   * Only the user who triggered it sees the reply. Defaults to true: every reply is private
   * unless it is meant as a public display, which passes `ephemeral: false`.
   */
  ephemeral?: boolean;
}

// ───────────── Sending ─────────────

/** Reply to an interaction, or edit the reply if it was already deferred or answered. */
export async function replyRaw(
  interaction: RepliableInteraction,
  container: ContainerBuilder,
  { ephemeral = true }: SendOptions = {},
) {
  const flags = MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0);

  if (interaction.deferred && !interaction.replied) {
    // Slow handlers are deferred privately. A public reply replaces that private placeholder.
    if (ephemeral) return interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });

    await interaction.deleteReply().catch(() => undefined);
    return interaction.followUp({ components: [container], flags });
  }

  if (interaction.replied) return interaction.followUp({ components: [container], flags });

  return interaction.reply({ components: [container], flags });
}

export function reply<K extends TemplateName>(
  interaction: RepliableInteraction,
  name: K,
  opts: Templates[K],
  send: SendOptions = {},
) {
  return replyRaw(interaction, build(name, opts), send);
}

/** Post a template into a channel, outside an interaction. */
export function send<K extends TemplateName>(channel: SendableChannels, name: K, opts: Templates[K]) {
  return channel.send({ components: [build(name, opts)], flags: MessageFlags.IsComponentsV2 });
}
