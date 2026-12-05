import { defineModal, reply, __ } from '../../../src/sdk.ts';
import { activeRun, submitAnswer } from '../lib/runner.ts';

/** The text box from an event's answer button. Custom ID: teams:answer:<runId> */
export default defineModal({
  name: 'answer',
  async execute(interaction, [runId]) {
    const a = activeRun(Number(runId));
    if (!a || a.run.status !== 'open') {
      return reply(interaction, 'info', { body: __('This event has closed.') });
    }

    const answer = interaction.fields.getTextInputValue('answer');
    return submitAnswer(interaction, a, answer);
  },
});
