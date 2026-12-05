import { ChannelType, SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, send, __ } from '../../../src/sdk.ts';

const POSTABLE_CHANNELS = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('echo')
    .setDescription('Post a message as the bot')
    .addChannelOption((o) => o
      .setName('channel')
      .setDescription('Where to post')
      .setRequired(true)
      .addChannelTypes(...POSTABLE_CHANNELS))
    .addStringOption((o) => o
      .setName('message')
      .setDescription('The message text')
      .setRequired(true)
      .setMaxLength(3500))
    .addStringOption((o) => o
      .setName('title')
      .setDescription('Optional heading')
      .setMaxLength(200)),

  permission: 'core.echo',

  async execute(interaction) {
    const channel = interaction.options.getChannel('channel', true, [...POSTABLE_CHANNELS]);
    // Lets admins type "\n" in the slash command to get a line break.
    const body = interaction.options.getString('message', true).replace(/\n/g, '\n');
    const title = interaction.options.getString('title') ?? undefined;

    if (title) {
      await send(channel, 'info', { title, body });
    } else {
      await channel.send(body);
    }

    await reply(interaction, 'success', { body: __('Posted in %1.', `<#${channel.id}>`) }, { ephemeral: true });
  },
});
