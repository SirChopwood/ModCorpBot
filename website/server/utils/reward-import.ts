/**
 * Reads rows of "this Discord account earned that" for the achievements and items import.
 *
 * The first row names the columns: 'Discord ID', then 'Achievement' and/or 'Item', and optionally
 * 'Quantity', 'Name' and 'Date'. Column names ignore case, spaces and punctuation.
 */

const MAX_ROWS = 2000;
const MAX_QUANTITY = 1000;

const COLUMNS = {
  discordId: ['discordid', 'userid', 'discord', 'id'],
  achievement: ['achievement', 'achievements'],
  item: ['item', 'items'],
  quantity: ['quantity', 'qty', 'amount'],
  name: ['name', 'displayname', 'username'],
  date: ['date', 'earned', 'earnedon'],
};

export interface Named {
  id: number;
  name: string;
}

export interface RewardImportOptions {
  achievements: Named[];
  items: Named[];
  /** Given to rows that name no achievement or item. */
  fallback?: { kind: 'achievements' | 'items'; id: number } | null;
  /** YYYY-MM-DD for rows without a date. Defaults to now. */
  date?: string | null;
}

export interface RewardImport {
  users: { discordId: string; name: string }[];
  /** `at` is in Unix seconds, as the database stores it. */
  achievements: { discordId: string; id: number; at: number }[];
  items: { discordId: string; id: number; qty: number }[];
  errors: string[];
  warnings: string[];
}

const bad = (message: string) => createError({ statusCode: 400, message });

function readDiscordId(cell: string) {
  // Also accepts a copied mention, <@123>.
  const id = cell.trim().replace(/^<@!?(\d+)>$/, '$1');

  if (/^\d+([.,]\d+)?E\+?\d+$/i.test(id)) {
    throw bad('the spreadsheet shortened this ID. Format the column as plain text and enter the IDs again');
  }
  if (!/^\d{17,20}$/.test(id)) throw bad('not a Discord ID');

  return id;
}

/** Noon UTC, so the day reads the same in most time zones. */
function readDate(cell: string) {
  const text = cell.trim();
  const at = new Date(`${text}T12:00:00Z`);

  const real = /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(at.getTime()) && at.toISOString().startsWith(text);
  if (!real) throw bad(`"${text}" is not a date. Use YYYY-MM-DD`);
  if (Date.parse(`${text}T00:00:00Z`) > Date.now()) throw bad('the date cannot be in the future');

  return Math.floor(Math.min(at.getTime(), Date.now()) / 1000);
}

function readQuantity(cell: string) {
  const qty = cell.trim() ? Number(cell) : 1;
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QUANTITY) {
    throw bad(`quantity must be a whole number from 1 to ${MAX_QUANTITY}`);
  }
  return qty;
}

/** Finds each '|'-separated name (or #id) in the list. */
function readRewards(cell: string, list: Named[], label: string) {
  const names = cell.split('|').map((s) => s.trim()).filter(Boolean);

  return names.map((name) => {
    const matches = list.filter((x) => `#${x.id}` === name || x.name.trim().toLowerCase() === name.toLowerCase());
    if (!matches.length) throw bad(`no ${label} called "${name}"`);
    if (matches.length > 1) {
      throw bad(`more than one ${label} is called "${name}". Use ${matches.map((m) => `#${m.id}`).join(' or ')}`);
    }
    return matches[0]!.id;
  });
}

export function readRewardRows(rows: string[][], options: RewardImportOptions): RewardImport {
  const { achievements, items, fallback } = options;
  if (rows.length - 1 > MAX_ROWS) throw bad(`Import at most ${MAX_ROWS} rows at a time`);

  const header = rows[0]!.map(columnKey);
  const column = (names: string[]) => header.findIndex((h) => names.includes(h));
  const columns = {
    discordId: column(COLUMNS.discordId),
    achievement: column(COLUMNS.achievement),
    item: column(COLUMNS.item),
    quantity: column(COLUMNS.quantity),
    name: column(COLUMNS.name),
    date: column(COLUMNS.date),
  };

  if (columns.discordId < 0) throw bad('Missing column: Discord ID');
  if (columns.achievement < 0 && columns.item < 0 && !fallback) {
    throw bad('Add an Achievement or Item column, or choose a reward for everyone');
  }
  if (fallback && !(fallback.kind === 'items' ? items : achievements).some((x) => x.id === fallback.id)) {
    throw bad('The chosen reward no longer exists');
  }

  const defaultDate = options.date ? readDate(options.date) : Math.floor(Date.now() / 1000);

  // Keyed so repeated rows merge: achievements are owned once, item quantities add up.
  const users = new Map<string, string>();
  const earned = new Map<string, RewardImport['achievements'][number]>();
  const given = new Map<string, RewardImport['items'][number]>();
  const errors: string[] = [];

  rows.slice(1).forEach((row, i) => {
    const cell = (index: number) => (index >= 0 ? row[index] ?? '' : '');

    try {
      const discordId = readDiscordId(cell(columns.discordId));
      const achievementIds = readRewards(cell(columns.achievement), achievements, 'achievement');
      const itemIds = readRewards(cell(columns.item), items, 'item');
      const qty = readQuantity(cell(columns.quantity));
      const at = cell(columns.date).trim() ? readDate(cell(columns.date)) : defaultDate;

      if (!achievementIds.length && !itemIds.length) {
        if (!fallback) throw bad('no achievement or item');
        (fallback.kind === 'items' ? itemIds : achievementIds).push(fallback.id);
      }

      const name = cell(columns.name).trim().slice(0, 80);
      users.set(discordId, users.get(discordId) || name);

      for (const id of achievementIds) {
        const key = `${discordId}:${id}`;
        const previous = earned.get(key);
        earned.set(key, { discordId, id, at: Math.min(at, previous?.at ?? at) });
      }

      for (const id of itemIds) {
        const key = `${discordId}:${id}`;
        given.set(key, { discordId, id, qty: qty + (given.get(key)?.qty ?? 0) });
      }
    } catch (e) {
      // The parser drops blank rows, so the ID helps find the row when the number is off.
      const id = cell(columns.discordId).trim().slice(0, 30) || 'no ID';
      errors.push(`Row ${i + 2} (${id}): ${(e as { message?: string }).message}.`);
    }
  });

  // Sheets keep 15 digits of a number, so longer IDs stored as numbers end in zeros. Real ones rarely do.
  const rounded = [...users.keys()].filter((id) => /^0+$/.test(id.slice(15))).length;
  const warnings = rounded
    ? [`${rounded} IDs end in zeros, which usually means the spreadsheet rounded them. Format the column as plain text and enter the IDs again.`]
    : [];

  return {
    users: [...users].map(([discordId, name]) => ({ discordId, name: name || `Player ${discordId.slice(-4)}` })),
    achievements: [...earned.values()],
    items: [...given.values()],
    errors,
    warnings,
  };
}
