/** Creates an overlay link. Overlays that show scores are tied to the active competition. */
export default defineEventHandler(async (event) => {
  const guildId = getRouterParam(event, 'id')!;
  const user = await requirePermission(event, guildId, OVERLAYS_MANAGE);
  const db = useDB(event);
  const body = await readBody<{ type: string; label?: string; options?: Record<string, string> }>(event);

  const type = OVERLAY_TYPES[body.type as OverlayType];
  if (!type) throw createError({ statusCode: 400, message: 'Unknown overlay type' });

  let competitionId: number | null = null;
  if (type.needsCompetition) {
    const competition = await activeCompetition(db, guildId);
    if (!competition) throw createError({ statusCode: 400, message: 'Start a competition first' });
    competitionId = competition.id;
  }

  // Keep only the options this type knows about, trimmed to a sane length.
  const options: Record<string, string> = {};
  for (const key of type.options) {
    if (body.options?.[key]) options[key] = String(body.options[key]).slice(0, 50);
  }

  const [link] = await db.insert(schema.overlayLinks)
    .values({
      token: newToken(),
      type: body.type,
      guildId,
      competitionId,
      options,
      label: (body.label ?? '').slice(0, 80),
      createdBy: user.id,
    })
    .returning();
  await audit(db, user.id, 'overlay.create', guildId, { id: link!.id, type: body.type });

  return { ...link!, url: overlayUrl(event, link!) };
});
