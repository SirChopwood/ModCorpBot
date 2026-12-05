import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { openClassPicker } from '../lib/engine.ts';

/** "Pick class" on the raid intro. Custom ID: raids:pick:<raidId> */
export default defineButton({
  name: 'pick',
  async execute(interaction, [raidId]) {
    if (!interaction.isButton()) return reply(interaction, 'error', { body: __('This button no longer works.') });

    return openClassPicker(interaction, Number(raidId));
  },
});
