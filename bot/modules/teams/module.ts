import { defineModule } from '../../src/sdk.ts';
import { registerEventType, unregisterModuleTypes } from './lib/registry.ts';
import { startRunner, stopRunner } from './lib/runner.ts';
import { startActions, stopActions } from './lib/actions.ts';
import { autoPlace, resetAutoPlace } from './lib/autoplace.ts';

export default defineModule({
  name: 'teams',
  description: 'Team competitions: signups, points, leaderboards and quick events.',
  dependencies: ['profile'],

  // Any module can add event types by putting files in an event-types/ folder.
  folders: {
    'event-types': ({ module, path, exported }) => registerEventType(module, path, exported),
  },

  async setup(ctx) {
    await startRunner(ctx);
    startActions(ctx);
  },

  // Players given a team role by hand join that team the first time they use the bot.
  beforeInteraction: (interaction, ctx) => autoPlace(interaction, ctx.log),

  async teardown() {
    resetAutoPlace();
    stopActions();
    stopRunner();
    unregisterModuleTypes('teams');
  },
});
