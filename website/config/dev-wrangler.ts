import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const SOURCE_CONFIG = 'wrangler.jsonc';
const DEV_CONFIG = '.wrangler.dev.json';

// Keys left out of the dev copy. The Durable Object only exists in the built worker, so
// wrangler's dev proxy warns about it; dev doesn't use it (see server/utils/live.ts).
const DEV_EXCLUDED_KEYS = ['durable_objects', 'migrations'];

/**
 * Writes a copy of wrangler.jsonc for `nuxt dev` without the Durable Object, and returns its path.
 * The copy sits beside wrangler.jsonc so relative paths and .dev.vars still resolve.
 */
export function writeDevWranglerConfig(): string | undefined {
  if (!existsSync(SOURCE_CONFIG)) {
    return undefined;
  }

  const config = parseJsonc(readFileSync(SOURCE_CONFIG, 'utf8'));
  for (const key of DEV_EXCLUDED_KEYS) {
    delete config[key];
  }

  writeFileSync(DEV_CONFIG, JSON.stringify(config, null, 2));
  return DEV_CONFIG;
}

/** Parses JSONC: strips comments and trailing commas, leaving string contents untouched. */
function parseJsonc(text: string): Record<string, unknown> {
  let json = '';
  let i = 0;

  while (i < text.length) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      const end = findStringEnd(text, i);
      json += text.slice(i, end + 1);
      i = end + 1;
    } else if (char === '/' && next === '/') {
      const lineEnd = text.indexOf('\n', i);
      i = lineEnd === -1 ? text.length : lineEnd;
    } else if (char === '/' && next === '*') {
      const blockEnd = text.indexOf('*/', i + 2);
      i = blockEnd === -1 ? text.length : blockEnd + 2;
    } else if (char === ',' && isTrailingComma(text, i)) {
      i++;
    } else {
      json += char;
      i++;
    }
  }

  return JSON.parse(json);
}

/** Returns the index of the closing quote for the string that opens at `start`. */
function findStringEnd(text: string, start: number): number {
  let i = start + 1;
  while (i < text.length && text[i] !== '"') {
    i += text[i] === '\\' ? 2 : 1;
  }
  return i;
}

function isTrailingComma(text: string, index: number): boolean {
  return /^\s*[}\]]/.test(text.slice(index + 1));
}
