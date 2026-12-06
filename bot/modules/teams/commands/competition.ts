import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, __ } from '../../../src/sdk.ts';
import { teamsApi } from '../lib/client.ts';
import { postBoard } from '../lib/actions.ts';
import { requireCompetition } from '../lib/guard.ts';
import { formatTime, hasQuietHours, parseTime } from '../lib/quiet.ts';
import type { Competition } from '../lib/client.ts';

/** "No events from 04:00 to 16:00 UTC.", or that there are no quiet hours. */
function quietText(c: Competition) {
  if (!hasQuietHours(c)) return __('No quiet hours: events can run at any time of day.');
  return __('No automatic events from %1 to %2 UTC.', formatTime(c.quietStart), formatTime(c.quietEnd));
}

export default defineCommand({
  data: new SlashCommandBuilder()
    .setName('competition')
    .setDescription('Run a team competition')
    .addSubcommand((s) => s
      .setName('start')
      .setDescription('Start a competition')
      .addStringOption((o) => o.setName('name').setDescription('Name').setRequired(true).setMaxLength(80)))
    .addSubcommand((s) => s
      .setName('end')
      .setDescription('End the competition. Scores are kept.'))
    .addSubcommand((s) => s
      .setName('signups')
      .setDescription('Open or close signups')
      .addBooleanOption((o) => o.setName('open').setDescription('Open?').setRequired(true)))
    .addSubcommand((s) => s
      .setName('schedule')
      .setDescription('Automatic events')
      .addBooleanOption((o) => o.setName('on').setDescription('Run events automatically').setRequired(true))
      .addIntegerOption((o) => o.setName('every').setDescription('Minutes between events').setMinValue(1).setMaxValue(1440))
      .addIntegerOption((o) => o.setName('random').setDescription('Up to this many extra minutes, at random').setMinValue(0).setMaxValue(1440)))
    .addSubcommand((s) => s
      .setName('quiet')
      .setDescription('Hours of the day, in UTC, when automatic events do not start')
      .addStringOption((o) => o.setName('start').setDescription('Quiet from, like 04:00 (UTC). Leave both empty to turn off.'))
      .addStringOption((o) => o.setName('end').setDescription('Quiet until, like 16:00 (UTC)')))
    .addSubcommand((s) => s
      .setName('board')
      .setDescription('Post the signup board in this channel')),

  permission: 'teams.manage',

  async execute(interaction) {
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId!;

    if (sub === 'start') {
      const name = interaction.options.getString('name', true);
      const { competition } = await teamsApi.createCompetition(guildId, name, interaction.user.id);
      return reply(interaction, 'success', {
        title: competition.name,
        body: __('Competition started. Add teams with /team add, then post the signup board with /competition board.'),
      });
    }

    const data = await requireCompetition(interaction);
    if (!data) return;
    const { competition } = data;

    if (sub === 'end') {
      await teamsApi.updateCompetition(competition.id, { end: true });
      return reply(interaction, 'success', { body: __('%1 has ended. Final scores stay on the website.', competition.name) });
    }

    if (sub === 'signups') {
      const open = interaction.options.getBoolean('open', true);
      await teamsApi.updateCompetition(competition.id, { signupsOpen: open });
      return reply(interaction, 'success', { body: open ? __('Signups are open.') : __('Signups are closed.') });
    }

    if (sub === 'schedule') {
      const patch: Record<string, unknown> = { autoEvents: interaction.options.getBoolean('on', true) };

      const every = interaction.options.getInteger('every');
      const random = interaction.options.getInteger('random');
      if (every !== null) patch.eventInterval = every;
      if (random !== null) patch.eventJitter = random;

      const { competition: updated } = await teamsApi.updateCompetition(competition.id, patch);
      const body = updated.autoEvents
        ? `${__('Events run every %1 minutes, plus up to %2 at random.', String(updated.eventInterval), String(updated.eventJitter))}
${quietText(updated)}`
        : __('Automatic events are off.');
      return reply(interaction, 'success', { body });
    }

    if (sub === 'quiet') {
      const startText = interaction.options.getString('start');
      const endText = interaction.options.getString('end');

      // Both empty turns quiet hours off.
      let quiet = { quietStart: null as number | null, quietEnd: null as number | null };

      if (startText !== null || endText !== null) {
        const start = parseTime(startText ?? '');
        const end = parseTime(endText ?? '');

        if (start === null || end === null) {
          return reply(interaction, 'error', { body: __('Give both times as hours and minutes in UTC, like 04:00 and 16:00.') });
        }

        quiet = { quietStart: start, quietEnd: end };
      }

      const { competition: updated } = await teamsApi.updateCompetition(competition.id, quiet);
      return reply(interaction, 'success', { body: quietText(updated) });
    }

    // board: the public signup board goes in this channel; the confirmation stays private.
    const result = await postBoard(guildId, 'board', interaction.channelId);
    return reply(interaction, 'success', { body: result });
  },
});
