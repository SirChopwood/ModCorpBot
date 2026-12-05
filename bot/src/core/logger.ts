import chalk from 'chalk';
import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'action' | 'denied' | 'warn' | 'error';

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, action: 2, denied: 2, warn: 3, error: 4 };

const LEVEL_STYLE: Record<LogLevel, (s: string) => string> = {
  debug: chalk.gray,
  info: chalk.cyan,
  action: chalk.green,
  denied: chalk.magenta,
  warn: chalk.yellow,
  error: chalk.red.bold,
};

// Module tags get a stable colour from their name, so the same module always looks the same.
const TAG_COLOURS = [chalk.blue, chalk.magentaBright, chalk.cyanBright, chalk.greenBright, chalk.yellowBright, chalk.blueBright, chalk.redBright];
function tagColour(tag: string) {
  let hash = 0;
  for (const ch of tag) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return TAG_COLOURS[hash % TAG_COLOURS.length]!;
}

export interface LogDetails {
  user?: string;
  action?: string;
  result?: string;
  error?: unknown;
}

const LOG_DIR = join(import.meta.dirname, '..', '..', 'logs');
const KEEP_DAYS = 14;
let minLevel: LogLevel = 'info';
let currentFile = '';

export function setLogLevel(level: string | undefined) {
  if (level && level in ORDER) minLevel = level as LogLevel;
}

function fileFor(date: Date) {
  const name = `${date.toISOString().slice(0, 10)}.log`;
  if (name !== currentFile) {
    currentFile = name;
    try {
      mkdirSync(LOG_DIR, { recursive: true });
      const old = readdirSync(LOG_DIR).filter((f) => f.endsWith('.log')).sort().slice(0, -KEEP_DAYS);
      for (const f of old) rmSync(join(LOG_DIR, f), { force: true });
    } catch {
      // Logging must never crash the bot.
    }
  }
  return join(LOG_DIR, name);
}

function pad(s: string, n: number) {
  return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length);
}

function write(level: LogLevel, tag: string, message: string, details: LogDetails = {}) {
  if (ORDER[level] < ORDER[minLevel]) return;
  const now = new Date();
  const time = now.toTimeString().slice(0, 8);
  const parts = [message];
  if (details.user) parts.push(`user=${details.user}`);
  if (details.action) parts.push(`action=${details.action}`);
  if (details.result) parts.push(`result=${details.result}`);
  let stack = '';
  if (details.error) stack = details.error instanceof Error ? (details.error.stack ?? details.error.message) : String(details.error);

  const line = parts.join(' | ');
  const console_ = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log;
  console_(`${chalk.gray(time)} ${LEVEL_STYLE[level](pad(level.toUpperCase(), 6))} ${tagColour(tag)(pad(tag, 10))} ${line}${stack ? `\n${chalk.gray(stack)}` : ''}`);

  try {
    appendFileSync(fileFor(now), `${now.toISOString()} ${pad(level, 6)} ${pad(tag, 10)} ${line}${stack ? `\n${stack}` : ''}\n`);
  } catch {
    // Ignore file errors; the console line above is enough.
  }
}

export interface Logger {
  debug(message: string, details?: LogDetails): void;
  info(message: string, details?: LogDetails): void;
  action(message: string, details?: LogDetails): void;
  denied(message: string, details?: LogDetails): void;
  warn(message: string, details?: LogDetails): void;
  error(message: string, details?: LogDetails): void;
  child(tag: string): Logger;
}

export function createLogger(tag: string): Logger {
  return {
    debug: (m, d) => write('debug', tag, m, d),
    info: (m, d) => write('info', tag, m, d),
    action: (m, d) => write('action', tag, m, d),
    denied: (m, d) => write('denied', tag, m, d),
    warn: (m, d) => write('warn', tag, m, d),
    error: (m, d) => write('error', tag, m, d),
    child: (t) => createLogger(t),
  };
}

export const log = createLogger('bot');
