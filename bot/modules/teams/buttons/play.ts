import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { activeRun } from '../lib/runner.ts';

/**
 * Every button an interactive event draws, on its public message or a private reply.
 * Custom ID: teams:play:<runId>:<action>:<args...>
 * The press goes to the event's onAction() with that action and those args.
 */
export default defineButton({
  name: 'play',
  async execute(interaction, [runId, action = '', ...args]) {
    const a = activeRun(Number(runId));
    const open = a && a.run.status === 'open' && !a.closing && a.type.onAction;

    if (!open) return reply(interaction, 'info', { body: __('This event has closed.') });

    await a.type.onAction!(a.play, interaction, action, args);

    // A press the event handled without replying (a pull in a tug of war) still needs acknowledging,
    // or Discord shows "This interaction failed".
    if (!interaction.replied && !interaction.deferred) await interaction.deferUpdate();
  },
});
