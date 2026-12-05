import { api, createLoggerFor } from './shared.ts';
import type { Content } from './client.ts';
import type { ButtonStyle } from 'discord.js';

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
 * An event type. Drop a file exporting defineEventType({...}) into any module's event-types/ folder.
 * The bot reports each type's fields to the website, which shows a matching content editor.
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

  /** share: every correct player helps their team. first: the first correct answer wins it all and ends the event. */
  mode: 'share' | 'first';

  /** Run-specific data worked out once at the start (shuffled choices, scrambled letters). Saved, so restarts keep it. */
  prepare?(content: Content): S;

  /** The public prompt shown once the event opens. */
  prompt(content: Content, state: S): string;

  /** An image shown under the prompt: a web link, or an uploaded file's key. */
  image?(content: Content, state: S): string | undefined;

  /**
   * How players answer. 'modal': a button opens a text box. 'buttons': one button per choice.
   * The answer passed to check() is the typed text or the chosen button's label.
   */
  input:
    | { kind: 'modal'; button: string; label: string }
    | { kind: 'buttons'; choices(content: Content, state: S): Choice[] };

  check(content: Content, state: S, answer: string): boolean;
}

export const defineEventType = <S extends Record<string, unknown>>(t: EventType<S>) => t as unknown as EventType;

const types = new Map<string, { module: string; type: EventType }>();
const log = createLoggerFor('event-types');
let reportTimer: NodeJS.Timeout | undefined;

export function registerEventType(module: string, path: string, exported: unknown) {
  const t = exported as EventType;

  const valid = t?.name
    && typeof t.prompt === 'function'
    && typeof t.check === 'function'
    && t.input;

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
