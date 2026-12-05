import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, __ } from '../../../src/sdk.ts';
import { eventType, eventTypeNames } from '../lib/registry.ts';
import { cancelEvent, startEvent } from '../lib/runner.ts';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('event')
    .setDescription('Quick team events')
    .addSubcommand((s) => s
      .setName('start')
      .setDescription('Start an event now')
      .addStringOption((o) => o.setName('type').setDescription('Event type (default: random)').setAutocomplete(true))
      .addBooleanOption((o) => o.setName('here').setDescription('Post only in this channel instead of the team channels')))
    .addSubcommand((s) => s
      .setName('cancel')
      .setDescription('Cancel the running event without scoring it')),

  permission: 'teams.events',

  async autocomplete(interaction) {
    const typed = String(interaction.options.getFocused()).toLowerCase();

    const choices = eventTypeNames()
      .map((name) => ({ name: eventType(name)!.label, value: name }))
      .filter((c) => c.name.toLowerCase().includes(typed))
      .slice(0, 25);

    await interaction.respond(choices);
  },

  async execute(interaction) {
    const guildId = interaction.guildId!;

    if (interaction.options.getSubcommand() === 'cancel') {
      const cancelled = await cancelEvent(guildId);
      if (!cancelled) return reply(interaction, 'info', { body: __('No event is running.') });
      return reply(interaction, 'success', { body: __('Event cancelled.') });
    }

    const result = await startEvent(guildId, {
      type: interaction.options.getString('type') ?? undefined,
      channelId: interaction.options.getBoolean('here') ? interaction.channelId : undefined,
    });

    if (!result.ok) return reply(interaction, 'error', { body: result.reason });
    return reply(interaction, 'success', { body: __('Started %1.', result.type) });
  },
});
