import { defineButton, replyRaw, userRef, __ } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { syncTeamRole, teamCard } from '../lib/views.ts';

// Signup board button. Custom ID: teams:join:<competitionId>
export default defineButton({
  name: 'join',

  async execute(interaction, [id]) {
    const r = await teamsApi.join(Number(id), userRef(interaction.user, interaction.member as never));

    if (!r.alreadyMember) {
      const member = interaction.inCachedGuild() ? interaction.member : null;
      await syncTeamRole(member, r.team);
    }

    const intro = r.alreadyMember ? __('You are already on this team.') : __('Welcome to %1!', r.team.name);
    await replyRaw(interaction, teamCard(r.team, intro), { ephemeral: true });
  },
});
