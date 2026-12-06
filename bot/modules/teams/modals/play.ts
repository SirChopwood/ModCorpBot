import { defineModal, reply, __ } from '../../../src/sdk.ts';
import { activeRun } from '../lib/runner.ts';

/**
 * A text box an interactive event opened with play.ask().
 * Custom ID: teams:play:<runId>:<action>:<args...>, the same shape as its buttons.
 */
export default defineModal({
  name: 'play',
  async execute(interaction, [runId, action = '', ...args]) {
    const a = activeRun(Number(runId));
    const open = a && a.run.status === 'open' && !a.closing && a.type.onAction;

    if (!open) return reply(interaction, 'info', { body: __('This event has closed.') });

    await a.type.onAction!(a.play, interaction, action, args);

    // Close the form quietly if the event didn't reply.
    if (!interaction.replied && !interaction.deferred) await interaction.deferUpdate();
  },
});
