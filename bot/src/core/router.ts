import type { CommandInteraction, Interaction, RepliableInteraction } from 'discord.js';
import { api } from './api.ts';
import { runContext } from './context.ts';
import { __ } from './i18n.ts';
import { findCommand, findHandler, isEnabledFor, modules } from './loader.ts';
import { createLogger } from './logger.ts';
import { hasPermission, isOwner } from './permissions.ts';
import { replyPaused, runInteraction } from './safety.ts';
import { reply } from '../templates/index.ts';

const log = createLogger('router');

async function deny(interaction: RepliableInteraction, module: string, action: string, key: string | undefined) {
  log.denied(action, {
    user: `${interaction.user.username} (${interaction.user.id})`,
    action,
    result: `missing ${key}`,
  });

  const sendDenied = () => reply(interaction, 'error', {
    title: __('Not allowed'),
    body: __('You do not have permission to do that.'),
  });

  await runContext.run({ module, guildId: interaction.guildId }, sendDenied).catch(() => undefined);
}

/** Paused: only owners, and only handlers marked allowWhilePaused (/status, /restart). */
function blockedByPause(interaction: Interaction, allowWhilePaused: boolean | undefined) {
  return api.paused && !(allowWhilePaused && isOwner(interaction.user.id));
}

/** "/team" or "/team join", for logs. */
function commandAction(interaction: CommandInteraction) {
  let action = `/${interaction.commandName}`;

  if (interaction.isChatInputCommand() && interaction.options.getSubcommand(false)) {
    action += ` ${interaction.options.getSubcommand()}`;
  }

  return action;
}

function replyTurnedOff(interaction: RepliableInteraction) {
  return reply(interaction, 'error', { body: __('This feature is turned off in this server.') }).catch(() => undefined);
}

/** Runs every enabled module's beforeInteraction hook. A failing hook never stops the interaction. */
async function runBeforeHooks(interaction: RepliableInteraction) {
  for (const m of modules.values()) {
    if (!m.def.beforeInteraction || !isEnabledFor(interaction.guildId, m.def.name)) continue;

    try {
      await runContext.run({ module: m.def.name, guildId: interaction.guildId }, () => m.def.beforeInteraction!(interaction, m.ctx));
    } catch (error) {
      log.child(m.def.name).error('beforeInteraction failed', { error });
    }
  }
}

/**
 * Sends every interaction to the right handler. Slash and context commands go by name.
 * Buttons, select menus and modals use custom IDs shaped module:name:arg1:arg2, so contributors never write routing code.
 */
export async function routeInteraction(interaction: Interaction) {
  const actor = {
    userId: interaction.user.id,
    guildId: interaction.guildId,
    member: interaction.member,
  };

  // ───────────── Autocomplete ─────────────

  if (interaction.isAutocomplete()) {
    const found = findCommand(interaction.commandName);
    if (!found || found.def.kind !== 'command' || !found.def.autocomplete) return;

    const { def, ctx, module } = found;

    try {
      await runContext.run({ module, guildId: interaction.guildId }, () => def.autocomplete!(interaction, ctx));
    } catch (error) {
      log.child(module).error(`autocomplete /${interaction.commandName} failed`, { error });
    }
    return;
  }

  // ───────────── Slash and context commands ─────────────

  if (interaction.isChatInputCommand() || interaction.isContextMenuCommand()) {
    const found = findCommand(interaction.commandName);
    if (!found) return;

    const { module, def, ctx } = found;
    const action = commandAction(interaction);

    const allowPaused = def.kind === 'command' ? def.allowWhilePaused : false;
    if (blockedByPause(interaction, allowPaused)) return replyPaused(interaction);

    if (!isEnabledFor(interaction.guildId, module)) return replyTurnedOff(interaction);
    if (!hasPermission(actor, def.permission)) return deny(interaction, module, action, def.permission);

    return runInteraction(interaction, { module, action }, async () => {
      await runBeforeHooks(interaction);

      if (def.kind === 'command' && interaction.isChatInputCommand()) return def.execute(interaction, ctx);
      if (def.kind === 'context' && interaction.isContextMenuCommand()) return def.execute(interaction, ctx);
      return undefined;
    });
  }

  // ───────────── Buttons, select menus and modals ─────────────

  if (interaction.isButton() || interaction.isAnySelectMenu() || interaction.isModalSubmit()) {
    const [module = '', name = '', ...args] = interaction.customId.split(':');

    // Placeholder buttons, such as the page counter on lists.
    if (module === 'core' && name === 'noop') return interaction.deferUpdate().catch(() => undefined);

    const kind = interaction.isModalSubmit() ? 'modals' : 'buttons';
    const found = findHandler(kind, module, name);
    if (!found) {
      log.warn(`No handler for custom ID ${interaction.customId}`);
      return reply(interaction, 'error', { body: __('This button no longer works.') }).catch(() => undefined);
    }

    const { def, ctx } = found;
    const action = `${module}:${name}`;

    const allowPaused = def.kind === 'button' ? def.allowWhilePaused : false;
    if (blockedByPause(interaction, allowPaused)) return replyPaused(interaction);

    if (!isEnabledFor(interaction.guildId, module)) return replyTurnedOff(interaction);
    if (!hasPermission(actor, def.permission)) return deny(interaction, module, action, def.permission);

    return runInteraction(interaction, { module, action }, async () => {
      await runBeforeHooks(interaction);

      if (def.kind === 'modal' && interaction.isModalSubmit()) return def.execute(interaction, args, ctx);
      if (def.kind === 'button' && !interaction.isModalSubmit()) return def.execute(interaction, args, ctx);
      return undefined;
    });
  }
}
