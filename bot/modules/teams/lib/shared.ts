export { api } from '../../../src/sdk.ts';
import { createLogger } from '../../../src/core/logger.ts';

export const createLoggerFor = (name: string) => createLogger(`teams:${name}`);
