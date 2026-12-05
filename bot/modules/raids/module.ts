import { defineModule, isEnabledFor, __ } from '../../src/sdk.ts';
import { registerActionHandler, unregisterActionHandler } from '../teams/lib/actions.ts';
import { cancelFromWebsite, startRaid, startRaids, stopRaids } from './lib/engine.ts';

export default defineModule({
  name: 'raids',
  description: 'Hour-long D&D-style raids played by teams in Discord, written on the website.',
  dependencies: ['teams'],

  setup(ctx) {
    startRaids(ctx);

    // The website's "Start in Discord" button.
    registerActionHandler('raids.start', async (guildId, payload) => {
      if (!isEnabledFor(guildId, 'raids')) throw new Error(__('Raids are off in this server.'));

      const result = await startRaid(guildId, Number(payload.contentId), { by: String(payload.by ?? '') || undefined });
      if (!result.ok) throw new Error(result.reason);
      return result.name;
    });

    // The website's "Cancel" button on a running raid.
    registerActionHandler('raids.cancel', async (guildId, payload) => cancelFromWebsite(guildId, Number(payload.raidId)));
  },

  teardown() {
    unregisterActionHandler('raids.start');
    unregisterActionHandler('raids.cancel');
    stopRaids();
  },
});
