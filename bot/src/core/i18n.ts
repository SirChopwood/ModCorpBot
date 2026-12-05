import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { runContext } from './context.ts';
import { createLogger } from './logger.ts';
import { config } from './state.ts';

const log = createLogger('locale');

/**
 * Seasonal text packs, Magento style: the original English text is the key.
 * A pack is a two-column CSV ("original","replacement") listing only what it changes.
 * Global packs live in src/locales/<pack>.csv, module packs in modules/<module>/locales/<pack>.csv.
 * Module packs win over the global pack for text used inside that module.
 */
const globalPacks = new Map<string, Map<string, string>>();
const modulePacks = new Map<string, Map<string, Map<string, string>>>(); // module -> pack -> strings

// ───────────── CSV ─────────────

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;

    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        // A doubled quote inside a quoted field is a literal quote.
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      quoted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;

      row.push(field);
      field = '';

      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);

  return rows;
}

// ───────────── Loading packs ─────────────

function readPackDir(dir: string) {
  const packs = new Map<string, Map<string, string>>();
  if (!existsSync(dir)) return packs;

  const csvFiles = readdirSync(dir).filter((f) => f.endsWith('.csv'));

  for (const file of csvFiles) {
    const strings = new Map<string, string>();
    const rows = parseCsv(readFileSync(join(dir, file), 'utf8'));

    for (const [from, to] of rows) {
      if (from && to !== undefined) strings.set(from, to);
    }

    packs.set(basename(file, '.csv'), strings);
  }

  return packs;
}

export function loadGlobalPacks() {
  globalPacks.clear();

  const dir = join(import.meta.dirname, '..', 'locales');
  for (const [name, strings] of readPackDir(dir)) {
    globalPacks.set(name, strings);
  }

  log.debug(`Global packs: ${[...globalPacks.keys()].join(', ') || 'none'}`);
}

export function loadModulePacks(module: string, moduleDir: string) {
  modulePacks.set(module, readPackDir(join(moduleDir, 'locales')));
}

export function unloadModulePacks(module: string) {
  modulePacks.delete(module);
}

/** Every pack name found anywhere, for /locale and the website dropdown. */
export function availablePacks() {
  const names = new Set(globalPacks.keys());

  for (const packs of modulePacks.values()) {
    for (const name of packs.keys()) names.add(name);
  }

  return [...names].sort();
}

// ───────────── Translate ─────────────

/**
 * Translate helper. Write plain English; %1, %2 ... are replaced by the extra arguments.
 *   __('Welcome to team %1!', team.name)
 * The server and module come from the running handler, so the right pack is used automatically.
 */
export function __(text: string, ...args: Array<string | number>): string {
  const ctx = runContext.getStore();
  const pack = config.textPack(ctx?.guildId);

  let out = text;
  if (pack) {
    // The module's own pack wins, then the global pack, then the original English.
    const fromModule = ctx && modulePacks.get(ctx.module)?.get(pack)?.get(text);
    const fromGlobal = globalPacks.get(pack)?.get(text);
    out = fromModule ?? fromGlobal ?? text;
  }

  return out.replace(/%(\d+)/g, (m, n: string) => {
    const v = args[Number(n) - 1];
    return v === undefined ? m : String(v);
  });
}
