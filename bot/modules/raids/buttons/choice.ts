import { defineButton, reply, __ } from '../../../src/sdk.ts';
import { chooseOption } from '../lib/engine.ts';

/** A round's action menu. Custom ID: raids:choice:<raidId>:<encounter>:<round> */
export default defineButton({
  name: 'choice',
  async execute(interaction, [raidId, encounter, round]) {
    if (!interaction.isStringSelectMenu()) return reply(interaction, 'error', { body: __('This button no longer works.') });

    return chooseOption(interaction, Number(raidId), Number(encounter), Number(round));
  },
});
