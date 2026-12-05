import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { previewClass } from '../lib/engine.ts';

/** The class menu in the private picker: previews the chosen class. Custom ID: raids:class:<raidId> */
export default defineButton({
  name: 'class',
  async execute(interaction, [raidId]) {
    if (!interaction.isStringSelectMenu()) return reply(interaction, 'error', { body: __('This button no longer works.') });

    return previewClass(interaction, Number(raidId));
  },
});
