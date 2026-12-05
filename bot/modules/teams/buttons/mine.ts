import { defineButton, replyRaw } from '../../../src/sdk.ts';
import { profileCard } from '../../profile/lib/card.ts';

// Signup board "My team" button. Custom ID: teams:mine:<competitionId>
export default defineButton({
  name: 'mine',

  async execute(interaction) {
    const card = await profileCard(interaction.user, interaction.guildId);
    await replyRaw(interaction, card, { ephemeral: true });
  },
});
