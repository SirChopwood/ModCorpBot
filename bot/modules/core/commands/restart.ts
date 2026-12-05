import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, __ } from '../../../src/sdk.ts';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('restart')
    .setDescription('Restart the bot'),

  permission: 'core.restart',
  allowWhilePaused: true,

  async execute(interaction) {
    await reply(interaction, 'confirm', {
      title: __('Restart the bot?'),
      body: __('The bot will be offline for a few seconds while Pterodactyl starts it again.'),
      confirmId: 'core:restart:yes',
      cancelId: 'core:restart:no',
      confirmLabel: __('Restart'),
    });
  },
});
