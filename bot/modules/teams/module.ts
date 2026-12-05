import { defineModule } from '../../src/sdk.ts';
import { registerEventType, unregisterModuleTypes } from './lib/registry.ts';
import { startRunner, stopRunner } from './lib/runner.ts';
import { startActions, stopActions } from './lib/actions.ts';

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

  async teardown() {
    stopActions();
    stopRunner();
    unregisterModuleTypes('teams');
  },
});
