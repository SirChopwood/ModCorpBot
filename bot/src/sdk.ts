/**
 * Everything a module needs, in one import:
 *   import { defineCommand, reply, __ } from '../../../src/sdk.ts';
 */

// Define helpers and handler types.
export {
  defineModule,
  defineCommand,
  defineContextCommand,
  defineButton,
  defineModal,
  defineEvent,
  defineTask,
  type ModuleContext,
  type FolderHandler,
} from './core/types.ts';

// Replies and message templates.
export {
  reply,
  replyRaw,
  send,
  build,
  buttonRow,
  COLOURS,
  type TemplateButton,
  type Field,
} from './templates/index.ts';

// Text packs.
export { __, availablePacks } from './core/i18n.ts';

// Website API and live config.
export { api, ApiError } from './core/api.ts';
export { config } from './core/state.ts';

// Permissions.
export { hasPermission, isOwner, keyMatches } from './core/permissions.ts';
export type { Actor } from './core/permissions.ts';

// Everything else.
export { registerStatus, unregisterStatus } from './core/status.ts';
export { runSafe } from './core/safety.ts';
export { userRef, siteUrl } from './core/users.ts';
export { isEnabledFor } from './core/loader.ts';
