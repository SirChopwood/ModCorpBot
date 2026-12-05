import { eq } from 'drizzle-orm';
import type { RaidSnapshot } from '../../../database/raid-types';

/** The event type the bot gives a raid's event run. */
const RAID_EVENT_TYPE = 'raid';

/**
 * Starts a raid run for an event run the bot has just created. The raid and the server's classes
 * are copied into the run, so editing them on the website cannot change a raid in progress.
 */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const db = useDB(event);
  const body = asRecord(await readBody(event));
  const by = typeof body.by === 'string' && body.by ? body.by : null;

  // The event run must be a raid run that is still going, and not have a raid yet.
  const runId = requireId(body.eventRunId, 'Event run');
  const run = await db.query.eventRuns.findFirst({ where: eq(schema.eventRuns.id, runId) });
  if (!run) throw createError({ statusCode: 404, message: 'Event run not found' });

  if (run.type !== RAID_EVENT_TYPE) throw createError({ statusCode: 400, message: 'That event run is not a raid' });

  const runEnded = run.status === 'finished' || run.status === 'cancelled';
  if (runEnded) throw createError({ statusCode: 400, message: 'That event run has already ended' });

  const taken = await db.query.raids.findFirst({ columns: { id: true }, where: eq(schema.raids.eventRunId, run.id) });
  if (taken) throw createError({ statusCode: 409, message: 'That event run already has a raid' });

  // The raid must belong to the competition's server.
  const competition = await getCompetition(db, run.competitionId);
  const content = await requireRaidContent(db, body.contentId);

  if (content.guildId !== competition.guildId) {
    throw createError({ statusCode: 400, message: 'That raid belongs to another server' });
  }

  const classes = await guildClasses(db, competition.guildId);

  const snapshot: RaidSnapshot = {
    name: content.name,
    data: content.data,
    timings: content.timings,
    scoring: content.scoring,
    classes: classes.map((c) => ({
      id: c.id,
      name: c.name,
      description: c.description,
      colour: c.colour,
      icon: c.icon,
      image: classImageUrl(event, c.image),
      modifiers: c.modifiers,
    })),
  };

  const [raid] = await db.insert(schema.raids)
    .values({
      guildId: competition.guildId,
      competitionId: competition.id,
      eventRunId: run.id,
      contentId: content.id,
      snapshot,
      startedBy: by,
    })
    .returning();

  // The raid takes over the overlays, so the website's on-screen message goes.
  await db.delete(schema.overlayBanners).where(eq(schema.overlayBanners.guildId, competition.guildId));

  await audit(db, by ?? 'bot', 'raid.start', competition.guildId, { raidId: raid!.id, contentId: content.id });

  return raid;
});
