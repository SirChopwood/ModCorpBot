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

const STYLE = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
};

export function buttonRow(buttons: TemplateButton[]) {
  const row = new ActionRowBuilder<MessageActionRowComponentBuilder>();
  for (const b of buttons.slice(0, 5)) {
    const btn = new ButtonBuilder().setLabel(b.label).setDisabled(b.disabled ?? false);
    if (b.url) btn.setStyle(ButtonStyle.Link).setURL(b.url);
    else btn.setStyle(STYLE[b.style ?? 'secondary']).setCustomId(b.customId ?? 'core:noop');
    if (b.emoji) btn.setEmoji(b.emoji);
    row.addComponents(btn);
  }
  return row;
}

function progressBar(value: number, max: number, width = 12) {
  const ratio = max > 0 ? Math.min(Math.max(value / max, 0), 1) : 0;
  const filled = Math.round(ratio * width);
  return `${'▰'.repeat(filled)}${'▱'.repeat(width - filled)} ${Math.round(ratio * 100)}%`;
}

/** Builds the container for a template. Exported so modules can tweak it before sending. */
export function build<K extends TemplateName>(name: K, opts: Templates[K]): ContainerBuilder {
  const o = opts as Base & Record<string, unknown>;
  const accent = o.colour ?? {
    info: COLOURS.info, success: COLOURS.success, error: COLOURS.error, confirm: COLOURS.confirm,
    list: COLOURS.info, card: COLOURS.info, board: COLOURS.info, progress: COLOURS.info,
  }[name];
  const c = new ContainerBuilder().setAccentColor(accent);

  const title = o.title ?? (name === 'error' ? __('Something went wrong') : undefined);
  const header = [title ? `### ${title}` : '', o.body ?? ''].filter(Boolean).join('\n');

  if (name === 'card' && (opts as Templates['card']).thumbnail) {
    c.addSectionComponents((s) =>
      s.addTextDisplayComponents((t) => t.setContent(header || '​'))
        .setThumbnailAccessory((th) => th.setURL((opts as Templates['card']).thumbnail!)),
    );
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
    c.addTextDisplayComponents((t) => t.setContent(slice.length ? slice.join('\n') : __('Nothing to show.')));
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
    c.addSeparatorComponents((s) => s);
    c.addTextDisplayComponents((t) => t.setContent(o.fields!.map((f) => `**${f.name}**\n${f.value}`).join('\n')));
  }

  if (name === 'confirm') {
    const cf = opts as Templates['confirm'];
    buttons = [
      { label: cf.confirmLabel ?? __('Confirm'), customId: cf.confirmId, style: 'danger' },
      { label: __('Cancel'), customId: cf.cancelId },
      ...buttons,
    ];
  }

  const footer = name === 'error' && (opts as Templates['error']).reference
    ? `${o.footer ? `${o.footer} · ` : ''}${__('Reference')}: \`${(opts as Templates['error']).reference}\``
    : o.footer;
  if (footer) c.addTextDisplayComponents((t) => t.setContent(`-# ${footer}`));

  for (let i = 0; i < buttons.length; i += 5) c.addActionRowComponents(buttonRow(buttons.slice(i, i + 5)));
  return c;
}

export interface SendOptions {
  /** Only the user who triggered it sees the reply. Defaults to true for error and confirm. */
  ephemeral?: boolean;
}

/** Reply to an interaction, or edit the reply if it was already deferred or answered. */
export async function replyRaw(interaction: RepliableInteraction, container: ContainerBuilder, { ephemeral = false }: SendOptions = {}) {
  const flags = MessageFlags.IsComponentsV2 | (ephemeral ? MessageFlags.Ephemeral : 0);
  if (interaction.deferred && !interaction.replied) return interaction.editReply({ components: [container], flags: MessageFlags.IsComponentsV2 });
  if (interaction.replied) return interaction.followUp({ components: [container], flags });
  return interaction.reply({ components: [container], flags });
}

export function reply<K extends TemplateName>(interaction: RepliableInteraction, name: K, opts: Templates[K], send: SendOptions = {}) {
  const ephemeral = send.ephemeral ?? (name === 'error' || name === 'confirm');
  return replyRaw(interaction, build(name, opts), { ephemeral });
}

/** Post a template into a channel, outside an interaction. */
export function send<K extends TemplateName>(channel: SendableChannels, name: K, opts: Templates[K]) {
  return channel.send({ components: [build(name, opts)], flags: MessageFlags.IsComponentsV2 });
}
