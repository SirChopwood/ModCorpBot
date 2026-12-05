import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { confirmClass } from '../lib/engine.ts';

/** Confirms the class previewed in the private picker. Custom ID: raids:confirm:<raidId>:<classId> */
export default defineButton({
  name: 'confirm',
  async execute(interaction, [raidId, classId]) {
    if (!interaction.isButton()) return reply(interaction, 'error', { body: __('This button no longer works.') });

    return confirmClass(interaction, Number(raidId), Number(classId));
  },
});
