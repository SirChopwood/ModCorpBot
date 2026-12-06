import type {
  AutocompleteInteraction,
  ButtonInteraction,
  ChatInputCommandInteraction,
  Client,
  ClientEvents,
  MessageContextMenuCommandInteraction,
  ModalSubmitInteraction,
  RESTPostAPIApplicationCommandsJSONBody,
  RepliableInteraction,
  AnySelectMenuInteraction,
  UserContextMenuCommandInteraction,
} from 'discord.js';
import type { Logger } from './logger.ts';

/** Passed to every handler: the Discord client, a logger tagged with the module, and helpers. */
export interface ModuleContext {
  client: Client;
  module: string;
  log: Logger;
  /** This module's settings for a server, defaults filled in from config.example.json. */
  settings<T extends Record<string, unknown> = Record<string, unknown>>(guildId: string | null | undefined): T;
}

/** Anything with toJSON(), such as SlashCommandBuilder or ContextMenuCommandBuilder. */
interface CommandData {
  name: string;
  toJSON(): RESTPostAPIApplicationCommandsJSONBody;
}

/**
 * A permission key such as 'teams.manage'. Leave it out to let everyone use the handler.
 * Admins set who holds each key on the website.
 */
type Permission = string | undefined;

// ---- Folder: commands/ ----
export interface CommandDefinition {
  kind: 'command';
  data: CommandData;
  permission?: Permission;
  /** Allowed while the bot is paused (owners only). */
  allowWhilePaused?: boolean;
  execute(interaction: ChatInputCommandInteraction, ctx: ModuleContext): Promise<unknown> | unknown;
  autocomplete?(interaction: AutocompleteInteraction, ctx: ModuleContext): Promise<unknown> | unknown;
}

// ---- Folder: context/ ----
export interface ContextCommandDefinition {
  kind: 'context';
  data: CommandData;
  permission?: Permission;
  execute(
    interaction: UserContextMenuCommandInteraction | MessageContextMenuCommandInteraction,
    ctx: ModuleContext,
  ): Promise<unknown> | unknown;
}

// ---- Folder: buttons/ (buttons and select menus) ----
/** Custom IDs look like module:name:arg1:arg2. `args` holds the parts after the name. */
export interface ButtonDefinition {
  kind: 'button';
  name: string;
  permission?: Permission;
  allowWhilePaused?: boolean;
  execute(
    interaction: ButtonInteraction | AnySelectMenuInteraction,
    args: string[],
    ctx: ModuleContext,
  ): Promise<unknown> | unknown;
}

// ---- Folder: modals/ ----
export interface ModalDefinition {
  kind: 'modal';
  name: string;
  permission?: Permission;
  execute(interaction: ModalSubmitInteraction, args: string[], ctx: ModuleContext): Promise<unknown> | unknown;
}

// ---- Folder: events/ ----
export interface EventDefinition<E extends keyof ClientEvents = keyof ClientEvents> {
  kind: 'event';
  event: E;
  once?: boolean;
  execute(ctx: ModuleContext, ...args: ClientEvents[E]): Promise<unknown> | unknown;
}

// ---- Folder: tasks/ ----
export interface TaskDefinition {
  kind: 'task';
  name: string;
  /** How often to run, in milliseconds. */
  every: number;
  /** Run once straight after the module loads. */
  runOnStart?: boolean;
  run(ctx: ModuleContext): Promise<unknown> | unknown;
}

/**
 * A handler for a sub-folder the core does not know. Another module claims the folder name,
 * for example the Twitch module claims `twitch/`. Called once per file, with the file's default export.
 */
export type FolderHandler = (file: {
  module: string;
  path: string;
  exported: unknown;
}) => void | Promise<void>;

// ---- module.ts ----
export interface ModuleDefinition {
  name: string;
  description: string;
  /** Names of modules that must load first. */
  dependencies?: string[];
  /** Sub-folders this module handles for every module, such as { twitch: handler }. */
  folders?: Record<string, FolderHandler>;
  setup?(ctx: ModuleContext): Promise<void> | void;
  /**
   * Runs before every command, button, menu and modal in a server where this module is on,
   * whichever module handles it. The handler waits for it, so keep it quick. Errors are logged
   * and the interaction carries on.
   */
  beforeInteraction?(interaction: RepliableInteraction, ctx: ModuleContext): Promise<void> | void;
  teardown?(ctx: ModuleContext): Promise<void> | void;
}

// ───────────── Define helpers ─────────────
// Give each file a typed shape without writing `kind` by hand.

export const defineModule = (m: ModuleDefinition) => m;

export const defineCommand = (c: Omit<CommandDefinition, 'kind'>): CommandDefinition => ({
  kind: 'command',
  ...c,
});

export const defineContextCommand = (c: Omit<ContextCommandDefinition, 'kind'>): ContextCommandDefinition => ({
  kind: 'context',
  ...c,
});

export const defineButton = (b: Omit<ButtonDefinition, 'kind'>): ButtonDefinition => ({
  kind: 'button',
  ...b,
});

export const defineModal = (m: Omit<ModalDefinition, 'kind'>): ModalDefinition => ({
  kind: 'modal',
  ...m,
});

export const defineEvent = <E extends keyof ClientEvents>(e: Omit<EventDefinition<E>, 'kind'>): EventDefinition<E> => ({
  kind: 'event',
  ...e,
});

export const defineTask = (t: Omit<TaskDefinition, 'kind'>): TaskDefinition => ({
  kind: 'task',
  ...t,
});
