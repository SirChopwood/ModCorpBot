import { SlashCommandBuilder } from 'discord.js';
import { api, availablePacks, config, defineCommand, reply, __ } from '../../../src/sdk.ts';

const DEFAULT = 'default';

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('locale')
    .setDescription('Switch the seasonal text pack for this server')
    .addStringOption((o) => o
      .setName('pack')
      .setDescription('Text pack, or "default" for the normal text')
      .setRequired(true)
      .setAutocomplete(true)),

  permission: 'core.locale',

  async autocomplete(interaction) {
    const typed = interaction.options.getFocused().toLowerCase();

    const choices = [DEFAULT, ...availablePacks()]
      .filter((p) => p.toLowerCase().includes(typed))
      .slice(0, 25);

    await interaction.respond(choices.map((p) => ({ name: p, value: p })));
  },

  async execute(interaction) {
    const pack = interaction.options.getString('pack', true);

    if (pack !== DEFAULT && !availablePacks().includes(pack)) {
      return reply(interaction, 'error', { body: __('There is no text pack called %1.', pack) });
    }

    await api.put(`/guilds/${interaction.guildId}/text-pack`, { pack: pack === DEFAULT ? null : pack });
    await config.load();

    const body = pack === DEFAULT
      ? __('Text is back to normal.')
      : __('Text pack switched to %1.', pack);

    await reply(interaction, 'success', { body });
  },
});
