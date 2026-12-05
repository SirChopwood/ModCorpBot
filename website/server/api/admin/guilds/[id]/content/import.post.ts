/**
 * Bulk import from CSV text or a Google Sheet link.
 *
 * The first row names the columns: the type's field labels (or keys), plus optional 'Reward Points'
 * and 'Author'. Column names ignore case, spaces and punctuation. List fields use '|' between values.
 */

const MAX_ROWS = 2000;

/** Turns a Google Sheets link into its CSV export link. Only Google Sheets, so this cannot fetch arbitrary addresses. */
function sheetCsvUrl(link: string) {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    throw createError({ statusCode: 400, message: 'That is not a valid link' });
  }

  const match = url.hostname === 'docs.google.com' && url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
  if (!match) throw createError({ statusCode: 400, message: 'Use a Google Sheets link (docs.google.com/spreadsheets/...)' });

  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get('gid') ?? '0';
  return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=csv&gid=${gid}`;
}

async function readSheet(link: string) {
  const res = await fetch(sheetCsvUrl(link), { redirect: 'follow' });
  const isCsv = (res.headers.get('content-type') ?? '').includes('csv');
  if (!res.ok || !isCsv) {
    throw createError({ statusCode: 400, message: 'Could not read that sheet. Share it as "Anyone with the link can view".' });
  }
  return res.text();
}

export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, TEAMS_CONTENT);
  const db = useDB(event);
  const body = await readBody<{ type: string; csv?: string; sheet?: string; reward?: number }>(event);

  const type = (await eventTypes(db)).find((t) => t.name === body.type);
  if (!type) throw createError({ statusCode: 400, message: 'Unknown event type' });

  const text = body.sheet ? await readSheet(body.sheet) : (body.csv ?? '');
  const rows = parseCsv(text);
  if (rows.length < 2) throw createError({ statusCode: 400, message: 'Expected a header row and at least one row of content' });

  // Work out which column holds what.
  const header = rows[0]!.map(columnKey);
  const fieldColumn = (f: EventTypeField) => header.findIndex((h) => h === columnKey(f.key) || h === columnKey(f.label));
  const rewardColumn = header.findIndex((h) => REWARD_COLUMNS.includes(h));
  const creditColumn = header.findIndex((h) => CREDIT_COLUMNS.includes(h));

  const missing = type.fields.filter((f) => f.required && fieldColumn(f) < 0);
  if (missing.length) {
    throw createError({ statusCode: 400, message: `Missing columns: ${missing.map((f) => f.label).join(', ')}` });
  }

  const defaultReward = cleanReward(body.reward);
  const values: (typeof schema.eventContent.$inferInsert)[] = [];
  const errors: string[] = [];

  rows.slice(1, MAX_ROWS + 1).forEach((row, i) => {
    const isBlank = row.every((cell) => !cell.trim());
    if (isBlank) return;

    try {
      const data: Record<string, unknown> = {};
      for (const f of type.fields) {
        const column = fieldColumn(f);
        data[f.key] = column >= 0 ? row[column] : '';
      }

      values.push({
        guildId,
        type: type.name,
        data: cleanContent(type, data),
        reward: cleanReward(rewardColumn >= 0 ? row[rewardColumn] : undefined, defaultReward),
        credit: cleanCredit(creditColumn >= 0 ? row[creditColumn] : null),
        author: user.id,
      });
    } catch (e) {
      // Row numbers match the sheet: +1 for the header, +1 because sheets count from 1.
      errors.push(`Row ${i + 2}: ${(e as { message?: string }).message}`);
    }
  });

  await insertMany(db, schema.eventContent, values);
  await audit(db, user.id, 'content.import', guildId, { type: type.name, added: values.length, skipped: errors.length });

  return { added: values.length, errors: errors.slice(0, 20), skipped: errors.length };
});
