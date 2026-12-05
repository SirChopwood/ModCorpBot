import { ApplicationCommandType, ContextMenuCommandBuilder } from 'discord.js';
import { defineContextCommand, replyRaw } from '../../../src/sdk.ts';
import { profileCard } from '../lib/card.ts';

export default defineContextCommand({
  data: new ContextMenuCommandBuilder()
    .setName('View profile')
    .setType(ApplicationCommandType.User),

  async execute(interaction) {
    if (!interaction.isUserContextMenuCommand()) return;

    const card = await profileCard(interaction.targetUser, interaction.guildId);
    await replyRaw(interaction, card, { ephemeral: true });
  },
});
