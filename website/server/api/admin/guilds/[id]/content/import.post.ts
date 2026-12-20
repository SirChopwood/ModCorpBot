/**
 * Bulk import from CSV text or a Google Sheet link.
 *
 * The first row names the columns: the type's field labels (or keys), plus optional 'Reward Points'
 * and 'Author'. Column names ignore case, spaces and punctuation. List fields use '|' between values.
 */

const MAX_ROWS = 2000;

export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, TEAMS_CONTENT);
  const db = useDB(event);
  const body = await readBody<ImportSource & { type: string; reward?: number }>(event);

  const type = (await eventTypes(db)).find((t) => t.name === body.type);
  if (!type) throw createError({ statusCode: 400, message: 'Unknown event type' });

  const rows = await readImportRows(body);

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
