import { ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { activeRun, submitAnswer } from '../lib/runner.ts';

/**
 * Event answer buttons.
 *   teams:answer:<runId>           opens a text box
 *   teams:answer:<runId>:<choice>  answers with that choice
 */
export default defineButton({
  name: 'answer',
  async execute(interaction, [runId, choice]) {
    const a = activeRun(Number(runId));
    if (!a || a.run.status !== 'open' || !interaction.isButton()) {
      return reply(interaction, 'info', { body: __('This event has closed.') });
    }

    if (a.type.input.kind === 'modal') {
      const input = new TextInputBuilder()
        .setCustomId('answer')
        .setLabel(a.type.input.label.slice(0, 45))
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(200);

      const modal = new ModalBuilder()
        .setCustomId(`teams:answer:${a.run.id}`)
        .setTitle(a.type.label.slice(0, 45))
        .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));

      return interaction.showModal(modal);
    }

    const picked = a.type.input.choices(a.content, a.prep)[Number(choice)];
    return submitAnswer(interaction, a, picked?.label ?? '');
  },
});
