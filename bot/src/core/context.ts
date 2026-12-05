import { AsyncLocalStorage } from 'node:async_hooks';

/** Who and where the current handler is running for. Set by the safety wrapper, read by the text helper. */
export interface RunContext {
  module: string;
  guildId: string | null;
  userId?: string;
}

export const runContext = new AsyncLocalStorage<RunContext>();
