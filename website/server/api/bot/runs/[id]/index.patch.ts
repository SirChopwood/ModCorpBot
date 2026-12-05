import { eq } from 'drizzle-orm';
import type { RunStatus } from '../../../../database/schema';

interface RunPatch {
  status?: RunStatus;
  state?: Record<string, unknown>;
  opensAt?: number | null;
  closesAt?: number | null;
}

/** 'finished' is not here: only the finish route may set it, because it scores the run at the same time. */
const STATUSES: RunStatus[] = ['announced', 'open', 'closed', 'cancelled'];

/** The bot changes a run's status, or saves its state and times. */
export default defineEventHandler(async (event) => {
  requireBot(event);
  const id = Number(getRouterParam(event, 'id'));
  const db = useDB(event);
  const body = await readBody<RunPatch>(event);

  const set: Partial<typeof schema.eventRuns.$inferInsert> = {};

  if (body.status) {
    if (!STATUSES.includes(body.status)) throw createError({ statusCode: 400, message: 'Unknown status' });
    set.status = body.status;
    if (body.status === 'cancelled') set.finishedAt = new Date();
  }
  if (body.state) set.state = body.state;
  if (body.opensAt !== undefined) set.opensAt = body.opensAt ? new Date(body.opensAt) : null;
  if (body.closesAt !== undefined) set.closesAt = body.closesAt ? new Date(body.closesAt) : null;

  requireChanges(set);

  const [run] = await db.update(schema.eventRuns)
    .set(set)
    .where(eq(schema.eventRuns.id, id))
    .returning();
  if (!run) throw createError({ statusCode: 404, message: 'Run not found' });

  return run;
});
