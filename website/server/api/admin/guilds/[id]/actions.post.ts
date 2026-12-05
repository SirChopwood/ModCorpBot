/**
 * Website buttons that need the bot: post the signup board, start an event now.
 * Each type is checked here so the site can only ask for things the bot expects.
 */
const ACTIONS: Record<string, string> = {
  'teams.board': TEAMS_MANAGE,
  'teams.event': TEAMS_MANAGE,
  'teams.leaderboard': TEAMS_MANAGE,
  'raids.start': RAIDS_MANAGE,
  'raids.cancel': RAIDS_MANAGE,
};

export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const body = await readBody<{ type: string; payload?: Record<string, unknown> }>(event);

  // Each action type names the permission it needs.
  const key = ACTIONS[body.type];
  if (!key) throw createError({ statusCode: 400, message: 'Unknown action' });
  const user = await requirePermission(event, guildId, key);

  const db = useDB(event);
  const action = await queueBotAction(db, guildId, body.type, body.payload ?? {}, user.id);
  await audit(db, user.id, 'action.queue', guildId, { type: body.type, id: action.id });

  return action;
});
