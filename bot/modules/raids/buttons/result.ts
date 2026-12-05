import { defineButton } from '../../../src/sdk.ts';
import { showResult } from '../lib/engine.ts';

/** "My result" under a round's results. Custom ID: raids:result:<raidId>:<encounter>:<round> */
export default defineButton({
  name: 'result',
  async execute(interaction, [raidId, encounter, round]) {
    return showResult(interaction, Number(raidId), Number(encounter), Number(round));
  },
});
