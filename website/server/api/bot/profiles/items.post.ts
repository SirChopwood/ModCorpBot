interface ItemBody {
  user: unknown;
  itemId: number;
  qty?: number;
  by?: string;
  guildId?: string;
}

/** Give items (positive qty) or take them away (negative qty). */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = await readBody<ItemBody>(event);

  const user = await ensureDiscordUser(db, readDiscordUser(body.user));
  const qty = Number(body.qty ?? 1);
  const result = await changeItem(db, user.id, Number(body.itemId), qty);

  const action = qty > 0 ? 'item.give' : 'item.take';
  await audit(db, body.by ?? 'bot', action, body.guildId, { user: user.id, itemId: body.itemId, qty });

  return result;
});
