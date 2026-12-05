import { defineTask, isEnabledFor, type ModuleContext } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { isBusy, startEvent } from '../lib/runner.ts';

/**
 * Starts events automatically: every N minutes plus a random delay of up to M minutes,
 * as set per competition. The rhythm continues from the last event after a restart.
 */

const nextAt = new Map<number, number>();

const minutes = (n: number) => n * 60_000;

function nextDelay(interval: number, jitter: number) {
  const extra = Math.floor(Math.random() * (minutes(jitter) + 1));
  return minutes(interval) + extra;
}

async function checkGuild(ctx: ModuleContext, guildId: string) {
  const { competition } = await teamsApi.competition(guildId);

  if (!competition?.autoEvents) {
    if (competition) nextAt.delete(competition.id);
    return;
  }
  // Wait while anything runs, including a long event such as a raid.
  if (isBusy(guildId)) return;

  // First check since starting: continue from the last event rather than starting one straight away.
  if (!nextAt.has(competition.id)) {
    const { startedAt } = await teamsApi.lastRun(guildId);
    const from = startedAt ?? Date.now();
    nextAt.set(competition.id, from + nextDelay(competition.eventInterval, competition.eventJitter));
  }

  if (Date.now() < nextAt.get(competition.id)!) return;
  nextAt.set(competition.id, Date.now() + nextDelay(competition.eventInterval, competition.eventJitter));

  const result = await startEvent(guildId);
  if (!result.ok) ctx.log.warn(`Scheduled event skipped in ${guildId}: ${result.reason}`);
}

export default defineTask({
  name: 'event-scheduler',
  every: 60_000,
  async run(ctx) {
    for (const guildId of ctx.client.guilds.cache.keys()) {
      if (!isEnabledFor(guildId, 'teams')) continue;

      // One server's problem must not stop the others.
      try {
        await checkGuild(ctx, guildId);
      } catch (error) {
        ctx.log.error(`Event scheduler failed for ${guildId}`, { error });
      }
    }
  },
});
