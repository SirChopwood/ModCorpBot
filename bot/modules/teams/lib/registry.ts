import { api, createLoggerFor } from './shared.ts';
import type { ButtonStyle } from 'discord.js';
import type { Content, RunResults, ScoringMode } from './client.ts';
import type { Play, PlayInteraction, PlayView } from './play.ts';

interface Field {
  key: string;
  label: string;
  type: 'text' | 'textarea' | 'list' | 'image';
  required?: boolean;
  help?: string;
}

interface Choice {
  label: string;
  style?: keyof typeof ButtonStyle;
}

/**
 * How players take part.
 *   modal:   a button opens a text box; the typed text goes to check().
 *   buttons: one button per choice; the chosen label goes to check().
 *   custom:  the event draws its own buttons with view() and handles presses in onAction().
 */
export type EventInput<S> =
  | { kind: 'modal'; button: string; label: string }
  | { kind: 'buttons'; choices(content: Content, state: S): Choice[] }
  | { kind: 'custom' };

/**
 * An event type. Drop a file exporting defineEventType({...}) into any module's event-types/ folder.
 * The bot reports each type's fields to the website, which shows a matching content editor.
 *
 * Question events (trivia, anagram) need prompt, input and check. Interactive events use
 * input: { kind: 'custom' } with view() and onAction(), and get a `play` toolkit to work with.
 */
export interface EventType<S extends Record<string, unknown> = Record<string, unknown>> {
  name: string;
  label: string;
  description: string;

  /**
   * What the website asks for when adding content. 'list' fields hold several values; 'image' holds a link
   * or an uploaded file. Labels double as import column names, so match the sheet headers people use.
   */
  fields: Field[];

  /** How it is scored: see ScoringMode. Interactive events usually use 'points' with play.score(). */
  mode: ScoringMode;

  /**
   * How long it stays open, in seconds: a number, or worked out from the content (such as rounds
   * times round length). Leave it out to use the server's answer time.
   */
  duration?: number | ((content: Content) => number);

  /** Run-specific data worked out once at the start (shuffled choices, a hidden board). Saved, so restarts keep it. */
  prepare?(content: Content): S;

  /** The public prompt shown once the event opens. */
  prompt(content: Content, state: S): string;

  /** An image shown under the prompt: a web link, or an uploaded file's key. */
  image?(content: Content, state: S): string | undefined;

  input: EventInput<S>;

  /** Whether an answer is right. Needed for 'modal' and 'buttons' input. */
  check?(content: Content, state: S, answer: string): boolean;

  // ───── Interactive events ─────

  /**
   * Text and buttons drawn under the prompt. Drawn again whenever the event calls play.refresh().
   * teamId is the channel's team, or null for the shared event channel.
   *
   * closed is true for the results message, which keeps the event's final view (with every
   * button disabled) and adds the results below it. Use it to reveal what was hidden.
   */
  view?(play: Play<S>, teamId: number | null, closed: boolean): PlayView;

  /** A press on one of the event's buttons, on the public message or a private reply. */
  onAction?(play: Play<S>, interaction: PlayInteraction, action: string, args: string[]): unknown;

  /** When the event opens, and again if it is resumed after a restart. Start timers here. */
  onOpen?(play: Play<S>): unknown;

  /** Just before scoring: the last chance to record points, such as paying out a tug of war. */
  onClose?(play: Play<S>): unknown;

  /** Extra lines for a channel's results message. */
  summary?(play: Play<S>, results: RunResults, teamId: number | null): string | undefined;
}

export const defineEventType = <S extends Record<string, unknown>>(t: EventType<S>) => t as unknown as EventType;

const types = new Map<string, { module: string; type: EventType }>();
const log = createLoggerFor('event-types');
let reportTimer: NodeJS.Timeout | undefined;

export function registerEventType(module: string, path: string, exported: unknown) {
  const t = exported as EventType;

  // Question events need check(); interactive ones need onAction() instead.
  const handlesAnswers = t?.input?.kind === 'custom'
    ? typeof t.onAction === 'function'
    : typeof t?.check === 'function';

  const valid = t?.name && typeof t.prompt === 'function' && handlesAnswers;

  if (!valid) {
    log.warn(`${module}: ${path} is not an event type (export default defineEventType({...})), skipped`);
    return;
  }

  types.set(t.name, { module, type: t });
  scheduleReport();
}

export function unregisterModuleTypes(module: string) {
  let removed = false;

  for (const [name, entry] of types) {
    if (entry.module !== module) continue;
    types.delete(name);
    removed = true;
  }

  // Tell the website, so its content editor stops offering the removed types.
  if (removed) scheduleReport();
}

export function eventType(name: string) {
  return types.get(name)?.type;
}

export function eventTypeNames() {
  return [...types.keys()];
}

/** Tell the website which types exist. Debounced, because folder files register one by one. */
export function scheduleReport() {
  clearTimeout(reportTimer);

  reportTimer = setTimeout(() => {
    const list = [...types.values()].map(({ module, type }) => ({
      name: type.name,
      module,
      label: type.label,
      description: type.description,
      fields: type.fields,
    }));

    api.put('/event-types', { types: list })
      .then(() => log.info(`Reported ${list.length} event type(s)`))
      .catch((error) => log.warn('Could not report event types', { error }));
  }, 2000);
}
