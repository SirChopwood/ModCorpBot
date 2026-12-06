import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { activeRun, submitAnswer } from '../lib/runner.ts';

/**
 * Answer buttons of question events (trivia, anagram, quick draw).
 *   teams:answer:<runId>           opens a text box
 *   teams:answer:<runId>:<choice>  answers with that choice
 *
 * Interactive events use teams:play instead (buttons/play.ts).
 */

/** Discord's limit for a form's title and a text box's label. */
const MAX_TEXT_LABEL = 45;

const MAX_ANSWER_LENGTH = 200;

export default defineButton({
  name: 'answer',
  async execute(interaction, [runId, choice]) {
    const a = activeRun(Number(runId));

    if (!a || a.run.status !== 'open' || !interaction.isButton()) {
      return reply(interaction, 'info', { body: __('This event has closed.') });
    }

    const input = a.type.input;

    if (input.kind === 'modal') {
      return interaction.showModal(answerForm(a.run.id, a.type.label, input.label));
    }

    if (input.kind !== 'buttons') {
      return reply(interaction, 'info', { body: __('This button no longer works.') });
    }

    const picked = input.choices(a.content, a.play.state)[Number(choice)];
    return submitAnswer(interaction, a, picked?.label ?? '');
  },
});

/** The text box for typed answers. Its submission comes back to modals/answer.ts. */
function answerForm(runId: number, title: string, label: string) {
  const text = new TextInputBuilder()
    .setCustomId('answer')
    .setLabel(label.slice(0, MAX_TEXT_LABEL))
    .setStyle(TextInputStyle.Short)
    .setRequired(true)
    .setMaxLength(MAX_ANSWER_LENGTH);

  return new ModalBuilder()
    .setCustomId(`teams:answer:${runId}`)
    .setTitle(title.slice(0, MAX_TEXT_LABEL))
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(text));
}
