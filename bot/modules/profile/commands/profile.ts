import { SlashCommandBuilder, type SlashCommandIntegerOption, type SlashCommandUserOption } from 'discord.js';
import { api, defineCommand, hasPermission, replyRaw, reply, userRef, __ } from '../../../src/sdk.ts';
import { profileCard } from '../lib/card.ts';

function playerOption(o: SlashCommandUserOption) {
  return o.setName('user').setDescription('Player').setRequired(true);
}

function achievementOption(o: SlashCommandIntegerOption) {
  return o.setName('achievement').setDescription('Achievement').setRequired(true).setAutocomplete(true);
}

function itemOption(o: SlashCommandIntegerOption) {
  return o.setName('item').setDescription('Item').setRequired(true).setAutocomplete(true);
}

function amountOption(o: SlashCommandIntegerOption) {
  return o.setName('amount').setDescription('How many (default 1)').setMinValue(1).setMaxValue(1000);
}

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Player profiles')
    .addSubcommand((s) => s
      .setName('view')
      .setDescription('Show a profile')
      .addUserOption((o) => o.setName('user').setDescription('Whose profile (default: yours)')))
    .addSubcommand((s) => s
      .setName('grant')
      .setDescription('Give a player an achievement')
      .addUserOption(playerOption)
      .addIntegerOption(achievementOption))
    .addSubcommand((s) => s
      .setName('revoke')
      .setDescription('Take an achievement away')
      .addUserOption(playerOption)
      .addIntegerOption(achievementOption))
    .addSubcommand((s) => s
      .setName('give')
      .setDescription('Give a player an item')
      .addUserOption(playerOption)
      .addIntegerOption(itemOption)
      .addIntegerOption(amountOption))
    .addSubcommand((s) => s
      .setName('take')
      .setDescription('Take items away from a player')
      .addUserOption(playerOption)
      .addIntegerOption(itemOption)
      .addIntegerOption(amountOption)),

  async autocomplete(interaction) {
    const focused = interaction.options.getFocused(true);
    const typed = String(focused.value).toLowerCase();

    const path = focused.name === 'item' ? '/items' : '/achievements';
    const list = await api.get<{ id: number; name: string }[]>(path);

    const choices = list
      .filter((x) => x.name.toLowerCase().includes(typed))
      .slice(0, 25)
      .map((x) => ({ name: x.name.slice(0, 100), value: x.id }));

    await interaction.respond(choices);
  },

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      const target = interaction.options.getUser('user') ?? interaction.user;
      return replyRaw(interaction, await profileCard(target, interaction.guildId));
    }

    // Managing profiles needs its own key; viewing is open to everyone.
    const actor = { userId: interaction.user.id, guildId: interaction.guildId, member: interaction.member };
    if (!hasPermission(actor, 'profile.manage')) {
      return reply(interaction, 'error', { title: __('Not allowed'), body: __('You do not have permission to do that.') });
    }

    const target = interaction.options.getUser('user', true);
    const member = interaction.options.getMember('user');
    const guildMember = member && 'displayName' in member ? member : null;
    const mention = `<@${target.id}>`;

    const base = {
      user: userRef(target, guildMember),
      by: interaction.user.id,
      guildId: interaction.guildId,
    };

    if (sub === 'grant' || sub === 'revoke') {
      const achievementId = interaction.options.getInteger('achievement', true);

      if (sub === 'grant') {
        const r = await api.post<{ achievement: { name: string }; alreadyHad: boolean }>(
          '/profiles/achievements',
          { ...base, achievementId },
        );

        const body = r.alreadyHad
          ? __('%1 already has %2.', mention, r.achievement.name)
          : __('%1 earned %2!', mention, r.achievement.name);
        return reply(interaction, r.alreadyHad ? 'info' : 'success', { body });
      }

      const r = await api.post<{ removed: boolean }>(
        '/profiles/achievements',
        { ...base, achievementId, revoke: true },
      );

      const body = r.removed
        ? __('Achievement removed.')
        : __('They did not have that achievement.');
      return reply(interaction, r.removed ? 'success' : 'info', { body }, { ephemeral: true });
    }

    // give / take
    const itemId = interaction.options.getInteger('item', true);
    const amount = interaction.options.getInteger('amount') ?? 1;
    const qty = sub === 'give' ? amount : -amount;

    const r = await api.post<{ item: { name: string }; qty: number }>('/profiles/items', { ...base, itemId, qty });

    const body = sub === 'give'
      ? __('%1 received %2 ×%3. They now have %4.', mention, r.item.name, String(amount), String(r.qty))
      : __('Took %1 ×%2 from %3. They now have %4.', r.item.name, String(amount), mention, String(r.qty));
    return reply(interaction, 'success', { body });
  },
});
