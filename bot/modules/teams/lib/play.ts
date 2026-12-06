import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type AnySelectMenuInteraction,
  type ButtonInteraction,
  type MessageActionRowComponentBuilder,
  type ModalSubmitInteraction,
} from 'discord.js';
import { build, replyRaw, userRef, __ } from '../../../src/sdk.ts';
import { teamsApi, type Content } from './client.ts';

/**
 * The toolkit an interactive event gets while it runs: `play`. Everything generic lives here
 * (who is on which team, recording points, private replies, redrawing the public message,
 * timers, saving state), so an event file holds only its own rules.
 *
 * Buttons an event draws have custom IDs teams:play:<runId>:<action>:<args...>. Presses come
 * back to the event's onAction() with that action and those args.
 */

/** A button or menu press on one of the event's messages. */
export type PlayPress = ButtonInteraction | AnySelectMenuInteraction;

/** What can come back to an event: a press, or a text box the event asked for with play.ask(). */
export type PlayInteraction = PlayPress | ModalSubmitInteraction;

/** A text box for play.ask(). */
export interface PlayQuestion {
  title: string;
  label: string;
  placeholder?: string;
  maxLength?: number;
}

/** A button an event draws, on the public message or on a private reply. */
export interface PlayButton {
  label: string;
  /** Passed to the event's onAction(), with the args. */
  action: string;
  args?: (string | number)[];
  style?: keyof typeof ButtonStyle;
  disabled?: boolean;
}

/** What an event draws: text, then up to five rows of up to five buttons, then more text. */
export interface PlayView {
  title?: string;
  text?: string;
  rows?: PlayButton[][];
  /** Text below the buttons, such as an action log or a countdown. */
  after?: string;
}

/** A player, kept so the event can score them later (a clear bonus, a team vote paying out). */
export interface PlayerRef {
  discordId: string;
  username: string;
  displayName: string;
  avatar: string | null;
}

export interface TeamInfo {
  id: number;
  name: string;
  colour: number;
}

export interface Play<S = Record<string, unknown>> {
  readonly runId: number;
  readonly guildId: string;
  readonly content: Content;
  readonly teams: TeamInfo[];

  /** When answers close, in ms. */
  readonly closesAt: number;

  /**
   * The event's own state: what prepare() returned, which the event may change as it plays.
   * Call save() after changing it, so a restart picks up where it left off.
   */
  state: S;

  /** The player's team ID, or null if they aren't on a team. Asked once per player per event. */
  teamOf(interaction: PlayInteraction): Promise<number | null>;

  /** Like teamOf(), but tells a player who isn't on a team to join one. */
  requireTeam(interaction: PlayInteraction): Promise<number | null>;

  /** The player behind an interaction, to keep in state and score later. */
  player(interaction: PlayInteraction): PlayerRef;

  /**
   * Records a player's points for this event, replacing any earlier score. Used by events scored
   * in 'points' mode. Pass the interaction, or a player kept from play.player().
   * False if the player can't score (not on a team, or the event closed).
   */
  score(who: PlayInteraction | PlayerRef, points: number, details?: { answer?: string; correct?: boolean }): Promise<boolean>;

  /** A private reply that only the player sees, with optional buttons. */
  reply(interaction: PlayInteraction, view: PlayView): Promise<unknown>;

  /** Replaces the message the button was pressed on, such as a private reply's own buttons. */
  update(interaction: PlayPress, view: PlayView): Promise<unknown>;

  /**
   * Opens a text box. What the player types comes back to onAction() with this action and args;
   * read it with play.text(). Must be the first response to the press.
   */
  ask(interaction: PlayPress, question: PlayQuestion, action: string, args?: (string | number)[]): Promise<unknown>;

  /** The text typed into a box opened with play.ask(), or '' for a press. */
  text(interaction: PlayInteraction): string;

  /** Redraws the public message soon. Calls close together are batched into one edit. */
  refresh(): void;

  /** Saves the state to the website soon. Calls close together are batched. */
  save(): void;

  /** Runs fn after a delay, unless the event has ended by then. */
  later(ms: number, fn: () => unknown): void;

  /** Closes the event now and scores it. */
  end(): void;
}

/** What the runner hands over to make a play: the run's data and its controls. */
export interface PlaySetup<S> {
  runId: number;
  guildId: string;
  content: Content;
  teams: TeamInfo[];
  closesAt: number;
  state: S;
  refresh(): void;
  save(): void;
  end(): void;
  /** True once the event has finished or been cancelled. */
  isOver(): boolean;
  /** Logs an error from a timer, which has nobody else to report to. */
  onError(error: unknown): void;
}

/** A play, plus the runner's handle to stop its timers when the event ends. */
export interface PlayHandle<S> {
  play: Play<S>;
  stopTimers(): void;
}

export function createPlay<S>(setup: PlaySetup<S>): PlayHandle<S> {
  const teamByUser = new Map<string, number | null>();
  const timers = new Set<NodeJS.Timeout>();

  const player = (interaction: PlayInteraction): PlayerRef => userRef(interaction.user, interaction.member as never);
  const isPlayerRef = (who: PlayInteraction | PlayerRef): who is PlayerRef => 'discordId' in who;

  const play: Play<S> = {
    runId: setup.runId,
    guildId: setup.guildId,
    content: setup.content,
    teams: setup.teams,
    closesAt: setup.closesAt,
    state: setup.state,

    async teamOf(interaction) {
      const userId = interaction.user.id;
      if (teamByUser.has(userId)) return teamByUser.get(userId)!;

      const { teamId } = await teamsApi.playerTeam(setup.runId, player(interaction));
      teamByUser.set(userId, teamId);
      return teamId;
    },

    async requireTeam(interaction) {
      const teamId = await play.teamOf(interaction);
      if (teamId === null) await play.reply(interaction, { text: __('Join a team first to take part.') });

      return teamId;
    },

    player,

    async score(who, points, details = {}) {
      const result = await teamsApi.answer(
        setup.runId,
        isPlayerRef(who) ? who : player(who),
        details.answer ?? '',
        details.correct ?? false,
        { points, replace: true },
      );

      return result.accepted;
    },

    reply(interaction, view) {
      return replyRaw(interaction, playContainer(setup.runId, view));
    },

    update(interaction, view) {
      return interaction.update({ components: [playContainer(setup.runId, view)] });
    },

    ask(interaction, question, action, args = []) {
      const customId = playCustomId(setup.runId, action, args);
      return interaction.showModal(textForm(customId, question));
    },

    text(interaction) {
      if (!interaction.isModalSubmit()) return '';
      return interaction.fields.getTextInputValue(TEXT_INPUT_ID).trim();
    },

    refresh: () => setup.refresh(),
    save: () => setup.save(),
    end: () => setup.end(),

    later(ms, fn) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        if (setup.isOver()) return;

        Promise.resolve()
          .then(fn)
          .catch((error) => setup.onError(error));
      }, ms);

      timers.add(timer);
    },
  };

  function stopTimers() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  return { play, stopTimers };
}

// ───────────── Drawing ─────────────

/** The text box's ID inside a play.ask() form. */
const TEXT_INPUT_ID = 'text';

/** Discord's limit for a form's title and a text box's label. */
const MAX_TEXT_LABEL = 45;
const MAX_PLACEHOLDER = 100;

/** Discord's limits: five buttons per row, five rows per message, 80 characters per label. */
const MAX_ROWS = 5;
const MAX_PER_ROW = 5;
const MAX_LABEL = 80;

/** A label must have some text; a zero-width space draws an empty-looking button (a hidden tile). */
const BLANK_LABEL = '\u200b';

/** A button's custom ID: teams:play:<runId>:<action>:<args...> */
export function playCustomId(runId: number, action: string, args: (string | number)[] = []) {
  return ['teams', 'play', runId, action, ...args].join(':');
}

/**
 * Turns an event's rows of buttons into Discord rows, within Discord's limits.
 * allDisabled greys every button out, for the finished event.
 */
export function playRows(runId: number, rows: PlayButton[][] = [], allDisabled = false) {
  return rows.slice(0, MAX_ROWS).map((buttons) => {
    const row = new ActionRowBuilder<MessageActionRowComponentBuilder>();

    for (const b of buttons.slice(0, MAX_PER_ROW)) {
      const button = new ButtonBuilder()
        .setCustomId(playCustomId(runId, b.action, b.args))
        .setLabel(b.label.slice(0, MAX_LABEL) || BLANK_LABEL)
        .setStyle(ButtonStyle[b.style ?? 'Secondary'])
        .setDisabled(allDisabled || (b.disabled ?? false));

      row.addComponents(button);
    }

    return row;
  });
}

/** The form play.ask() opens: one text box. */
function textForm(customId: string, question: PlayQuestion) {
  const text = new TextInputBuilder()
    .setCustomId(TEXT_INPUT_ID)
    .setLabel(question.label.slice(0, MAX_TEXT_LABEL))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(question.maxLength ?? 200);

  if (question.placeholder) text.setPlaceholder(question.placeholder.slice(0, MAX_PLACEHOLDER));

  return new ModalBuilder()
    .setCustomId(customId)
    .setTitle(question.title.slice(0, MAX_TEXT_LABEL))
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(text));
}

/** A private message drawn from a view: title and text, then its buttons. */
function playContainer(runId: number, view: PlayView) {
  const container = build('info', { title: view.title, body: view.text });

  for (const row of playRows(runId, view.rows)) {
    container.addActionRowComponents(row);
  }

  if (view.after) container.addTextDisplayComponents((t) => t.setContent(view.after!));

  return container;
}
