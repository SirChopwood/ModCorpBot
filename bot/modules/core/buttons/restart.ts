import { build, defineButton, __ } from '../../../src/sdk.ts';
import { MessageFlags } from 'discord.js';

// Handles the Restart / Cancel buttons from /restart. Custom ID: core:restart:yes|no
export default defineButton({
  name: 'restart',
  permission: 'core.restart',
  allowWhilePaused: true,
  async execute(interaction, [answer], ctx) {
    if (answer !== 'yes') {
      await interaction.update({ components: [build('info', { body: __('Restart cancelled.') })], flags: MessageFlags.IsComponentsV2 });
      return;
    }
    await interaction.update({ components: [build('success', { body: __('Restarting now…') })], flags: MessageFlags.IsComponentsV2 });
    ctx.log.warn(`Restart requested by ${interaction.user.username}`);
    // Exiting cleanly lets Pterodactyl start the process again.
    setTimeout(() => process.exit(0), 1000);
  },
});
