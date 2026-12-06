import { SlashCommandBuilder, type ChatInputCommandInteraction, type SlashCommandIntegerOption } from 'discord.js';
import { defineCommand, replyRaw, reply, userRef, __ } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { resetAutoPlace } from '../lib/autoplace.ts';
import { requireCompetition, requireKey, teamChoices } from '../lib/guard.ts';
import { syncTeamRole, teamCard } from '../lib/views.ts';
import { profileCard } from '../../profile/lib/card.ts';

function teamOption(o: SlashCommandIntegerOption) {
  return o.setName('team').setDescription('Team').setRequired(true).setAutocomplete(true);
}

/** The team details shared by /team add and /team edit. Options left empty are not changed. */
function teamFields(interaction: ChatInputCommandInteraction) {
  return {
    name: interaction.options.getString('name') ?? undefined,
    colour: interaction.options.getString('colour') ?? undefined,
    roleId: interaction.options.getRole('role')?.id,
    channelId: interaction.options.getChannel('channel')?.id,
  };
}

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('team')
    .setDescription('Teams')
    .addSubcommand((s) => s
      .setName('join')
      .setDescription('Join a team'))
    .addSubcommand((s) => s
      .setName('info')
      .setDescription('Show a player\'s team')
      .addUserOption((o) => o.setName('user').setDescription('Player (default: you)')))
    .addSubcommand((s) => s
      .setName('add')
      .setDescription('Add a team')
      .addStringOption((o) => o.setName('name').setDescription('Name').setRequired(true).setMaxLength(50))
      .addStringOption((o) => o.setName('colour').setDescription('Hex colour, like #ff8800'))
      .addRoleOption((o) => o.setName('role').setDescription('Role given to members'))
      .addChannelOption((o) => o.setName('channel').setDescription('Team channel, where its events run')))
    .addSubcommand((s) => s
      .setName('edit')
      .setDescription('Change a team')
      .addIntegerOption(teamOption)
      .addStringOption((o) => o.setName('name').setDescription('New name').setMaxLength(50))
      .addStringOption((o) => o.setName('colour').setDescription('Hex colour, like #ff8800'))
      .addRoleOption((o) => o.setName('role').setDescription('Role given to members'))
      .addChannelOption((o) => o.setName('channel').setDescription('Team channel, where its events run')))
    .addSubcommand((s) => s
      .setName('move')
      .setDescription('Move a player to another team')
      .addUserOption((o) => o.setName('user').setDescription('Player').setRequired(true))
      .addIntegerOption(teamOption)),

  async autocomplete(interaction) {
    const typed = String(interaction.options.getFocused());
    await interaction.respond(await teamChoices(interaction.guildId!, typed));
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const data = await requireCompetition(interaction);
    if (!data) return;
    const { competition, teams } = data;

    // Open to everyone.
    if (sub === 'join') {
      const member = interaction.inCachedGuild() ? interaction.member : null;
      const result = await teamsApi.join(competition.id, userRef(interaction.user, interaction.member as never));
      if (!result.alreadyMember) await syncTeamRole(member, result.team);

      const intro = result.alreadyMember ? __('You are already on this team.') : __('Welcome to %1!', result.team.name);
      return replyRaw(interaction, teamCard(result.team, intro));
    }

    if (sub === 'info') {
      const target = interaction.options.getUser('user') ?? interaction.user;
      return replyRaw(interaction, await profileCard(target, interaction.guildId));
    }

    // Everything below manages teams.
    if (!(await requireKey(interaction, 'teams.manage'))) return;

    if (sub === 'add') {
      const team = await teamsApi.addTeam(competition.id, teamFields(interaction));
      resetAutoPlace(interaction.guildId!);
      return reply(interaction, 'success', { body: __('Added %1.', team.name), colour: team.colour });
    }

    if (sub === 'edit') {
      const teamId = interaction.options.getInteger('team', true);
      const team = await teamsApi.updateTeam(teamId, teamFields(interaction));
      resetAutoPlace(interaction.guildId!);
      return reply(interaction, 'success', { body: __('Saved %1.', team.name), colour: team.colour });
    }


    // move
    const target = interaction.options.getUser('user', true);
    const teamId = interaction.options.getInteger('team', true);
    const member = interaction.inCachedGuild()
      ? await interaction.guild.members.fetch(target.id).catch(() => null)
      : null;

    const result = await teamsApi.move(competition.id, userRef(target, member), teamId, interaction.user.id);
    const rolesUpdated = result.team ? await syncTeamRole(member, result.team, result.previous) : true;

    let body = __('Moved %1 to %2.', `<@${target.id}>`, result.team?.name ?? '?');
    if (!rolesUpdated) body += ` ${__('I could not update their roles. Check my role is above the team roles.')}`;
    return reply(interaction, 'success', { body });
  },
});
