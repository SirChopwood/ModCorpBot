/**
 * Everything a module needs, in one import:
 *   import { defineCommand, reply, __ } from '../../../src/sdk.ts';
 */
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
export { reply, replyRaw, send, build, buttonRow, COLOURS, type TemplateButton, type Field } from './templates/index.ts';
export { __, availablePacks } from './core/i18n.ts';
export { api, ApiError } from './core/api.ts';
export { config } from './core/state.ts';
export { hasPermission, isOwner, keyMatches } from './core/permissions.ts';
export { registerStatus, unregisterStatus } from './core/status.ts';
export { runSafe } from './core/safety.ts';
