interface ImportBody extends ImportSource {
  fallback?: RewardImportOptions['fallback'];
  date?: string;
  /** Only check the rows and report what would happen. */
  dryRun?: boolean;
}

const MAX_ERRORS = 20;

/**
 * Gives achievements and items to many Discord accounts from CSV text or a Google Sheet.
 * People who have never used the bot get a user row, which their account links to when they do.
 *
 * All or nothing: item quantities add up, so a half-finished import could not safely be run again.
 */
export default defineEventHandler(async (event) => {
  const { db, user, guildId } = await requireProfileManager(event);
  const body = await readBody<ImportBody>(event);

  const named = (kind: string) => {
    const { table } = collectableTable(kind);
    return db.select({ id: table.id, name: table.name }).from(table);
  };

  const parsed = readRewardRows(await readImportRows(body), {
    achievements: await named('achievements'),
    items: await named('items'),
    fallback: body.fallback,
    date: body.date,
  });

  const { users, achievements, items, warnings } = parsed;
  const errors = parsed.errors.slice(0, MAX_ERRORS);
  if (parsed.errors.length > MAX_ERRORS) errors.push(`And ${parsed.errors.length - MAX_ERRORS} more.`);

  // Rows travel as one JSON parameter each, which stays clear of D1's limits on parameters and queries.
  const d1 = cloudflareEnv(event).DB;
  const usersJson = JSON.stringify(users.map((u) => ({ ...u, id: crypto.randomUUID() })));
  const achievementsJson = JSON.stringify(achievements);
  const itemsJson = JSON.stringify(items);

  const [known, owned] = await d1.batch<{ n: number }>([
    d1.prepare(`
      SELECT count(*) AS n FROM json_each(?) r
      JOIN users u ON u.discord_id = r.value ->> 'discordId'
    `).bind(usersJson),
    d1.prepare(`
      SELECT count(*) AS n FROM json_each(?) r
      JOIN users u ON u.discord_id = r.value ->> 'discordId'
      JOIN user_achievements a ON a.user_id = u.id AND a.achievement_id = r.value ->> 'id'
    `).bind(achievementsJson),
  ]);

  const alreadyHad = owned!.results[0]!.n;
  const summary = {
    people: users.length,
    newPeople: users.length - known!.results[0]!.n,
    achievements: achievements.length - alreadyHad,
    alreadyHad,
    items: items.reduce((sum, x) => sum + x.qty, 0),
  };

  if (body.dryRun || errors.length) return { imported: false, ...summary, errors, warnings };

  await d1.batch([
    d1.prepare(`
      INSERT INTO users (id, discord_id, display_name, created_at)
      SELECT value ->> 'id', value ->> 'discordId', value ->> 'name', unixepoch() FROM json_each(?) WHERE true
      ON CONFLICT (discord_id) DO NOTHING
    `).bind(usersJson),
    d1.prepare(`
      INSERT INTO user_achievements (user_id, achievement_id, granted_by, granted_at)
      SELECT u.id, r.value ->> 'id', ?, r.value ->> 'at' FROM json_each(?) r
      JOIN users u ON u.discord_id = r.value ->> 'discordId' WHERE true
      ON CONFLICT (user_id, achievement_id) DO NOTHING
    `).bind(user.id, achievementsJson),
    d1.prepare(`
      INSERT INTO user_items (user_id, item_id, qty)
      SELECT u.id, r.value ->> 'id', r.value ->> 'qty' FROM json_each(?) r
      JOIN users u ON u.discord_id = r.value ->> 'discordId' WHERE true
      ON CONFLICT (user_id, item_id) DO UPDATE SET qty = qty + excluded.qty
    `).bind(itemsJson),
  ]);
  await audit(db, user.id, 'profiles.import', guildId, summary);

  return { imported: true, ...summary, errors, warnings };
});
