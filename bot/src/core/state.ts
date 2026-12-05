import { EventEmitter } from 'node:events';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { api } from './api.ts';
import { createLogger } from './logger.ts';

const log = createLogger('config');

export interface GuildModuleState {
  enabled: boolean;
  settings: Record<string, unknown>;
}

export interface GuildSettings {
  id: string;
  name: string;
  textPack: string | null;
  modules: Record<string, GuildModuleState>;
}

export interface PermissionRule {
  guildId: string;
  key: string;
  targetType: 'role' | 'user' | 'group' | 'twitch_role';
  targetId: string;
}

export interface UserGroup {
  id: string;
  name: string;
  discordIds: string[];
  twitchIds: string[];
}

export interface Bootstrap {
  revision: number;
  guilds: GuildSettings[];
  permissions: PermissionRule[];
  groups: UserGroup[];
}

const CONFIG_DIR = join(import.meta.dirname, '..', '..', 'config');
const CACHE_FILE = join(CONFIG_DIR, 'config.json');
const POLL_INTERVAL = 15_000;

/**
 * Holds everything the bot loads from the website: per-server settings, permission rules and user groups.
 * It polls a revision number and reloads when an admin changes something on the site.
 * Emits 'changed' after each reload.
 */
class ConfigState extends EventEmitter {
  data: Bootstrap = { revision: -1, guilds: [], permissions: [], groups: [] };
  loaded = false;
  private timer: NodeJS.Timeout | undefined;
  /** Module defaults from each module's config.example.json, used when a server has no saved value. */
  defaults = new Map<string, Record<string, unknown>>();

  async load() {
    const data = await api.get<Bootstrap>('/bootstrap');
    this.data = data;
    this.loaded = true;
    try {
      mkdirSync(CONFIG_DIR, { recursive: true });
      writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2));
      // One file per module: its live settings for every server, keyed by server ID.
      for (const name of this.defaults.keys()) {
        writeFileSync(join(CONFIG_DIR, `${name}.json`), JSON.stringify(this.moduleSettingsAll(name), null, 2));
      }
    } catch (error) {
      log.warn('Could not write config cache', { error });
    }
    log.info(`Config loaded (revision ${data.revision}, ${data.guilds.length} servers, ${data.permissions.length} rules)`);
    this.emit('changed');
  }

  /** Last cached copy, for reference while the API is down. */
  readCache(): Bootstrap | undefined {
    try {
      return JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as Bootstrap;
    } catch {
      return undefined;
    }
  }

  startPolling() {
    clearInterval(this.timer);
    this.timer = setInterval(() => void this.poll(), POLL_INTERVAL);
  }

  private async poll() {
    if (api.paused) return;
    try {
      const { revision } = await api.get<{ revision: number }>('/revision');
      if (revision !== this.data.revision) await this.load();
    } catch {
      // api.request already paused the bot and logged.
    }
  }

  guild(guildId: string | null | undefined) {
    return guildId ? this.data.guilds.find((g) => g.id === guildId) : undefined;
  }

  isModuleEnabled(guildId: string | null | undefined, module: string) {
    if (module === 'core') return true;
    const state = this.guild(guildId)?.modules[module];
    return state ? state.enabled : true;
  }

  /** A module's settings for one server, with defaults filled in. */
  moduleSettings<T extends Record<string, unknown> = Record<string, unknown>>(guildId: string | null | undefined, module: string): T {
    return { ...this.defaults.get(module), ...this.guild(guildId)?.modules[module]?.settings } as T;
  }

  private moduleSettingsAll(module: string) {
    return Object.fromEntries(this.data.guilds.map((g) => [g.id, this.moduleSettings(g.id, module)]));
  }

  textPack(guildId: string | null | undefined) {
    return this.guild(guildId)?.textPack ?? null;
  }
}

export const config = new ConfigState();
