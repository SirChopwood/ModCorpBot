import { ChannelType, SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, send, __ } from '../../../src/sdk.ts';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('echo')
    .setDescription('Post a message as the bot')
    .addChannelOption((o) => o.setName('channel').setDescription('Where to post').setRequired(true).addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addStringOption((o) => o.setName('message').setDescription('The message text').setRequired(true).setMaxLength(3500))
    .addStringOption((o) => o.setName('title').setDescription('Optional heading').setMaxLength(200)),
  permission: 'core.echo',
  async execute(interaction) {
    const channel = interaction.options.getChannel('channel', true, [ChannelType.GuildText, ChannelType.GuildAnnouncement]);
    const body = interaction.options.getString('message', true).replace(/\\n/g, '\n');
    const title = interaction.options.getString('title') ?? undefined;

    if (title) {
      await send(channel, 'info', { title, body });
    } else {
      await channel.send(body);
    }

    await reply(interaction, 'success', { body: __('Posted in %1.', `<#${channel.id}>`) }, { ephemeral: true });
  },
});
