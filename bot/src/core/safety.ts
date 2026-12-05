import { MessageFlags } from 'discord.js';
import { randomBytes } from 'node:crypto';
import type { Interaction, RepliableInteraction } from 'discord.js';
import { api } from './api.ts';
import { runContext } from './context.ts';
import { __ } from './i18n.ts';
import { createLogger } from './logger.ts';
import { reply } from '../templates/index.ts';

const log = createLogger('safety');

const AUTO_DEFER_MS = 2000;
const SLOW_WARN_MS = 60_000;

function refCode() {
  return randomBytes(3).toString('hex').toUpperCase();
}

function who(interaction: Interaction) {
  return `${interaction.user.username} (${interaction.user.id})`;
}

/** Discord drops an interaction not answered within 3 seconds, so defer if the handler is still busy. */
function startAutoDefer(repliable: RepliableInteraction) {
  return setTimeout(() => {
    if (repliable.replied || repliable.deferred) return;

    // Defer privately, so a slow handler's reply never lands in public or overwrites the message a button is on.
    const deferral = repliable.deferReply({ flags: MessageFlags.Ephemeral });
    deferral.catch(() => undefined);
  }, AUTO_DEFER_MS);
}

/**
 * Runs one interaction handler safely: sets the run context, defers automatically when work is slow,
 * logs the outcome, and turns any thrown error into a friendly error reply with a reference code.
 */
export async function runInteraction(
  interaction: Interaction,
  meta: { module: string; action: string },
  fn: () => Promise<unknown> | unknown,
) {
  const mlog = log.child(meta.module);
  const repliable = interaction.isRepliable() ? (interaction as RepliableInteraction) : undefined;
  const started = Date.now();

  const deferTimer = repliable ? startAutoDefer(repliable) : undefined;

  const slowTimer = setTimeout(() => {
    mlog.warn(`Still running after ${SLOW_WARN_MS / 1000}s`, { user: who(interaction), action: meta.action });
  }, SLOW_WARN_MS);

  try {
    const context = { module: meta.module, guildId: interaction.guildId, userId: interaction.user.id };
    await runContext.run(context, fn);

    mlog.action(`${meta.action} (${Date.now() - started}ms)`, {
      user: who(interaction),
      action: meta.action,
      result: 'ok',
    });
  } catch (error) {
    const ref = refCode();

    mlog.error(`${meta.action} failed [${ref}]`, {
      user: who(interaction),
      action: meta.action,
      result: 'error',
      error,
    });

    if (repliable) {
      const sendError = () => reply(repliable, 'error', {
        body: __('The bot hit a problem. Please try again, or pass the reference to an admin.'),
        reference: ref,
      });

      await runContext.run({ module: meta.module, guildId: interaction.guildId }, sendError).catch(() => undefined);
    }
  } finally {
    clearTimeout(deferTimer);
    clearTimeout(slowTimer);
  }
}

/** Runs any other code (events, tasks, setup) and logs instead of throwing. */
export async function runSafe(
  module: string,
  action: string,
  fn: () => Promise<unknown> | unknown,
  guildId: string | null = null,
) {
  try {
    await runContext.run({ module, guildId }, fn);
  } catch (error) {
    log.child(module).error(`${action} failed`, { action, result: 'error', error });
  }
}

/** Reply used for everything except owner commands while the API is down. */
export async function replyPaused(interaction: RepliableInteraction) {
  const content = {
    title: __('Temporarily unavailable'),
    body: __('The bot cannot reach its website right now. It will be back automatically in a moment.'),
  };

  await reply(interaction, 'info', content, { ephemeral: true }).catch(() => undefined);
}

export function installProcessHandlers() {
  process.on('unhandledRejection', (error) => log.error('Unhandled promise rejection', { error }));
  process.on('uncaughtException', (error) => log.error('Uncaught exception', { error }));

  api.on('paused', () => log.warn('Paused: only owners can use /status and /restart'));
}
