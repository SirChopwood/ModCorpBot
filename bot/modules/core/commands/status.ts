import { SlashCommandBuilder } from 'discord.js';
import { api, defineCommand, reply, __, type Field } from '../../../src/sdk.ts';
import { failed, modules } from '../../../src/core/loader.ts';
import { statusLines } from '../../../src/core/status.ts';

function uptime() {
  const s = Math.floor(process.uptime());

  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);

  const days = d ? `${d}d ` : '';
  return `${days}${h}h ${m}m`;
}

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('status')
    .setDescription('Show bot uptime, modules and connections'),

  permission: 'core.status',
  allowWhilePaused: true,

  async execute(interaction) {
    const failedList = [...failed.entries()].map(([name, why]) => `${name}: ${why}`);

    const fields: Field[] = [
      { name: __('Uptime'), value: uptime() },
      { name: __('Website API'), value: api.paused ? __('Unreachable (paused)') : __('Connected') },
      { name: __('Loaded modules'), value: [...modules.keys()].join(', ') || __('none') },
    ];

    if (failedList.length) {
      fields.push({ name: __('Failed modules'), value: failedList.join('\n') });
    }

    // Extra lines registered by modules, such as the Twitch connection.
    for (const line of statusLines()) {
      fields.push({ name: line.name, value: line.value });
    }

    await reply(interaction, 'info', { title: __('Bot status'), fields }, { ephemeral: true });
  },
});
