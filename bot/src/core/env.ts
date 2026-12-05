import { existsSync } from 'node:fs';
import { join } from 'node:path';

const envFile = join(import.meta.dirname, '..', '..', '.env');

if (existsSync(envFile)) process.loadEnvFile(envFile);

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in bot/.env (see .env.example)`);

  return value;
}

/** OWNER_IDS is a comma-separated list of Discord user IDs. */
const ownerIds = (process.env.OWNER_IDS ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

export const env = {
  token: required('DISCORD_TOKEN'),
  clientId: required('DISCORD_CLIENT_ID'),
  apiUrl: required('API_URL').replace(/\/$/, ''),
  apiKey: required('API_KEY'),
  ownerIds: new Set(ownerIds),
  logLevel: process.env.LOG_LEVEL,
};
