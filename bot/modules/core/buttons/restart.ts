import { build, defineButton, __ } from '../../../src/sdk.ts';
import { MessageFlags } from 'discord.js';

// Handles the Restart / Cancel buttons from /restart. Custom ID: core:restart:yes|no
export default defineButton({
  name: 'restart',
  permission: 'core.restart',
  allowWhilePaused: true,

  async execute(interaction, [answer], ctx) {
    if (answer !== 'yes') {
      const cancelled = build('info', { body: __('Restart cancelled.') });
      await interaction.update({ components: [cancelled], flags: MessageFlags.IsComponentsV2 });
      return;
    }

    const restarting = build('success', { body: __('Restarting now…') });
    await interaction.update({ components: [restarting], flags: MessageFlags.IsComponentsV2 });

    ctx.log.warn(`Restart requested by ${interaction.user.username}`);

    // Exiting cleanly lets Pterodactyl start the process again.
    setTimeout(() => process.exit(0), 1000);
  },
});
