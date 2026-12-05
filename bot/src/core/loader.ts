import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Routes, type Client, type ClientEvents } from 'discord.js';
import { api } from './api.ts';
import { env } from './env.ts';
import { availablePacks, loadModulePacks, unloadModulePacks } from './i18n.ts';
import { createLogger } from './logger.ts';
import { runSafe } from './safety.ts';
import { config } from './state.ts';
import type {
  ButtonDefinition,
  CommandDefinition,
  ContextCommandDefinition,
  EventDefinition,
  FolderHandler,
  ModalDefinition,
  ModuleContext,
  ModuleDefinition,
  TaskDefinition,
} from './types.ts';

const log = createLogger('loader');

export const MODULES_DIR = join(import.meta.dirname, '..', '..', 'modules');

/** Sub-folders the core understands. Any other folder is offered to modules that claim it. */
const KNOWN_FOLDERS = ['commands', 'context', 'buttons', 'modals', 'events', 'tasks'] as const;
const IGNORED_FOLDERS = new Set(['locales', 'lib', 'node_modules']);

/** The `kind` each known folder's files must export. */
const EXPECTED_KIND = {
  commands: 'command',
  context: 'context',
  buttons: 'button',
  modals: 'modal',
  events: 'event',
  tasks: 'task',
} as const;

interface Listener {
  event: keyof ClientEvents;
  once: boolean;
  fn: (...args: unknown[]) => void;
}

interface LoadedModule {
  def: ModuleDefinition;
  dir: string;
  ctx: ModuleContext;
  commands: Map<string, CommandDefinition>;
  contextCommands: Map<string, ContextCommandDefinition>;
  buttons: Map<string, ButtonDefinition>;
  modals: Map<string, ModalDefinition>;
  listeners: Listener[];
  tasks: TaskDefinition[];
  timers: NodeJS.Timeout[];
}

export const modules = new Map<string, LoadedModule>();

/** Modules that failed or were skipped this run, with the reason. */
export const failed = new Map<string, string>();

const folderHandlers = new Map<string, { owner: string; handler: FolderHandler }>();
const commandHashes = new Map<string, string>();

let client: Client;
let importVersion = 0;

// ───────────── Helpers ─────────────

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];

  const isSource = (f: string) => (f.endsWith('.ts') || f.endsWith('.js')) && !f.endsWith('.d.ts');

  return readdirSync(dir)
    .filter(isSource)
    .map((f) => join(dir, f));
}

/** Imports a file's default export. `bust` adds a query string so Node re-reads the file on reload. */
async function importDefault(file: string, bust: boolean): Promise<unknown> {
  const cacheBuster = bust ? `?v=${++importVersion}` : '';
  const url = pathToFileURL(file).href + cacheBuster;

  const mod = (await import(url)) as { default?: unknown };
  return mod.default;
}

function makeContext(name: string): ModuleContext {
  return {
    client,
    module: name,
    log: createLogger(name),
    settings: (guildId) => config.moduleSettings(guildId, name),
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function releaseFolderClaims(owner: string) {
  for (const [folder, claim] of folderHandlers) {
    if (claim.owner === owner) folderHandlers.delete(folder);
  }
}

/** A module's definition file: module.ts in source, module.js once built. */
function moduleFile(dir: string): string | undefined {
  return ['module.ts', 'module.js'].map((f) => join(dir, f)).find((f) => existsSync(f));
}

/** Folder names under modules/ that contain a module.ts (or module.js). */
function discover(): Map<string, string> {
  const found = new Map<string, string>();
  if (!existsSync(MODULES_DIR)) return found;

  for (const entry of readdirSync(MODULES_DIR)) {
    const dir = join(MODULES_DIR, entry);
    const isModule = statSync(dir).isDirectory() && !!moduleFile(dir);

    if (isModule) found.set(entry, dir);
  }

  return found;
}

/** Orders modules so each loads after its dependencies. Cycles and missing dependencies are reported, not thrown. */
function sortByDependencies(defs: Map<string, ModuleDefinition>): string[] {
  const order: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  const visit = (name: string, trail: string[]) => {
    if (state.get(name) === 'done') return;

    if (state.get(name) === 'visiting') {
      failed.set(name, `dependency cycle: ${[...trail, name].join(' -> ')}`);
      return;
    }

    state.set(name, 'visiting');

    for (const dep of defs.get(name)?.dependencies ?? []) {
      if (defs.has(dep)) visit(dep, [...trail, name]);
    }

    state.set(name, 'done');
    order.push(name);
  };

  for (const name of defs.keys()) visit(name, []);

  return order;
}

// ───────────── Loading ─────────────

export async function loadAll(discordClient: Client) {
  client = discordClient;

  const dirs = discover();
  const defs = new Map<string, ModuleDefinition>();
  const dirByName = new Map<string, string>();

  // Read every module.ts first, so dependencies can be ordered before anything loads.
  for (const [folder, dir] of dirs) {
    try {
      const def = (await importDefault(moduleFile(dir)!, false)) as ModuleDefinition | undefined;
      if (!def?.name) throw new Error('module.ts must export default defineModule({ name, description })');

      defs.set(def.name, def);
      dirByName.set(def.name, dir);
    } catch (error) {
      failed.set(folder, 'module.ts failed to load');
      log.error(`Could not read modules/${folder}/module.ts`, { error });
    }
  }

  for (const name of sortByDependencies(defs)) {
    if (failed.has(name)) continue;
    await loadModule(defs.get(name)!, dirByName.get(name)!, false);
  }

  const loadedNames = [...modules.keys()].join(', ');
  const failedNote = failed.size ? ` · failed: ${[...failed.keys()].join(', ')}` : '';
  log.info(`Loaded ${modules.size} module(s): ${loadedNames}${failedNote}`);
}

async function loadModule(def: ModuleDefinition, dir: string, bust: boolean): Promise<boolean> {
  const name = def.name;

  const missing = (def.dependencies ?? []).filter((d) => !modules.has(d));
  if (missing.length) {
    failed.set(name, `missing dependency: ${missing.join(', ')}`);
    log.warn(`Skipped ${name}: missing dependency ${missing.join(', ')}`);
    return false;
  }

  const loaded: LoadedModule = {
    def,
    dir,
    ctx: makeContext(name),
    commands: new Map(),
    contextCommands: new Map(),
    buttons: new Map(),
    modals: new Map(),
    listeners: [],
    tasks: [],
    timers: [],
  };

  try {
    // Settings defaults ship with the module; live values come from the website.
    const examplePath = join(dir, 'config.example.json');
    const defaults = existsSync(examplePath)
      ? (JSON.parse(readFileSync(examplePath, 'utf8')) as Record<string, unknown>)
      : {};
    config.defaults.set(name, defaults);

    loadModulePacks(name, dir);

    // Claim folders first, so a module can use the folder type it provides (teams ships its own event-types/).
    for (const [folder, handler] of Object.entries(def.folders ?? {})) {
      folderHandlers.set(folder, { owner: name, handler });
    }

    for (const folder of KNOWN_FOLDERS) {
      for (const file of tsFiles(join(dir, folder))) {
        const exported = await importDefault(file, bust);
        register(loaded, folder, file, exported);
      }
    }

    // Folders another module has claimed, such as twitch/.
    for (const entry of readdirSync(dir)) {
      const sub = join(dir, entry);

      const isKnown = (KNOWN_FOLDERS as readonly string[]).includes(entry);
      if (!statSync(sub).isDirectory() || IGNORED_FOLDERS.has(entry) || isKnown) continue;

      const claim = folderHandlers.get(entry);
      if (!claim) {
        log.warn(`${name}: no module handles the ${entry}/ folder, skipped`);
        continue;
      }

      for (const file of tsFiles(sub)) {
        const exported = await importDefault(file, bust);
        await claim.handler({ module: name, path: file, exported });
      }
    }

    if (def.setup) await def.setup(loaded.ctx);

    modules.set(name, loaded);
    failed.delete(name);
    startListenersAndTasks(loaded);

    return true;
  } catch (error) {
    failed.set(name, errorMessage(error));
    log.error(`Module ${name} failed to load and is disabled for this run`, { error });

    releaseFolderClaims(name);
    stopListenersAndTasks(loaded);
    unloadModulePacks(name);

    return false;
  }
}

/** Files one handler into the loaded module, after checking it was made with the right define helper. */
function register(m: LoadedModule, folder: (typeof KNOWN_FOLDERS)[number], file: string, exported: unknown) {
  const where = relative(MODULES_DIR, file);
  const def = exported as { kind?: string } | undefined;
  const expected = EXPECTED_KIND[folder];

  if (def?.kind !== expected) {
    const helper = `define${expected[0]!.toUpperCase()}${expected.slice(1)}()`;
    log.warn(`${where}: expected a default export made with ${helper}, skipped`);
    return;
  }

  switch (folder) {
    case 'commands': {
      const c = exported as CommandDefinition;

      const clash = findCommand(c.data.name);
      if (clash) return log.warn(`${where}: /${c.data.name} is already defined by ${clash.module}, skipped`);

      m.commands.set(c.data.name, c);
      break;
    }

    case 'context': {
      const c = exported as ContextCommandDefinition;
      m.contextCommands.set(c.data.name, c);
      break;
    }

    case 'buttons': {
      const b = exported as ButtonDefinition;
      m.buttons.set(b.name, b);
      break;
    }

    case 'modals': {
      const md = exported as ModalDefinition;
      m.modals.set(md.name, md);
      break;
    }

    case 'events': {
      const e = exported as EventDefinition;
      type RawExecute = (ctx: ModuleContext, ...a: unknown[]) => unknown;

      const fn = (...args: unknown[]) => {
        void runSafe(m.def.name, `event ${e.event}`, () => (e.execute as RawExecute)(m.ctx, ...args));
      };

      m.listeners.push({ event: e.event, once: e.once ?? false, fn });
      break;
    }

    case 'tasks':
      m.tasks.push(exported as TaskDefinition);
      break;
  }
}

// ───────────── Listeners and tasks ─────────────

function startListenersAndTasks(m: LoadedModule) {
  for (const { event, once, fn } of m.listeners) {
    if (once) client.once(event, fn as never);
    else client.on(event, fn as never);
  }

  for (const t of m.tasks) {
    // Tasks skip their turn while the API is down.
    const run = () => {
      void runSafe(m.def.name, `task ${t.name}`, () => (api.paused ? undefined : t.run(m.ctx)));
    };

    m.timers.push(setInterval(run, t.every));
    if (t.runOnStart) run();
  }
}

function stopListenersAndTasks(m: LoadedModule) {
  for (const { event, fn } of m.listeners) client.off(event, fn as never);
  for (const t of m.timers) clearInterval(t);

  m.listeners = [];
  m.timers = [];
}

// ───────────── Unloading and reloading ─────────────

async function unloadModule(name: string) {
  const m = modules.get(name);
  if (!m) return;

  stopListenersAndTasks(m);
  if (m.def.teardown) await runSafe(name, 'teardown', () => m.def.teardown!(m.ctx));

  releaseFolderClaims(name);
  unloadModulePacks(name);
  modules.delete(name);
}

/** Re-imports one module's files without restarting the bot. */
export async function reloadModule(name: string): Promise<{ ok: boolean; error?: string }> {
  const m = modules.get(name);
  const dir = m?.dir ?? discover().get(name);
  if (!dir) return { ok: false, error: `No module called ${name}` };

  await unloadModule(name);

  try {
    const def = (await importDefault(moduleFile(dir)!, true)) as ModuleDefinition;
    const ok = await loadModule(def, dir, true);
    await syncCommands();

    return ok ? { ok } : { ok, error: failed.get(name) };
  } catch (error) {
    failed.set(name, errorMessage(error));
    return { ok: false, error: failed.get(name) };
  }
}

// ───────────── Lookups ─────────────

/** A module counts as on for a server only if it and every module it depends on are enabled there. */
export function isEnabledFor(guildId: string | null | undefined, name: string): boolean {
  const m = modules.get(name);
  if (!m) return false;
  if (!config.isModuleEnabled(guildId, name)) return false;

  return (m.def.dependencies ?? []).every((d) => isEnabledFor(guildId, d));
}

export function findCommand(commandName: string) {
  for (const [module, m] of modules) {
    const def = m.commands.get(commandName) ?? m.contextCommands.get(commandName);
    if (def) return { module, def, ctx: m.ctx };
  }

  return undefined;
}

export function findHandler(kind: 'buttons' | 'modals', module: string, name: string) {
  const m = modules.get(module);
  const def = m?.[kind].get(name);

  return m && def ? { def, ctx: m.ctx } : undefined;
}

// ───────────── Syncing with Discord and the website ─────────────

/**
 * Registers slash and context commands per server, containing only the modules enabled there.
 * Server commands update instantly, so enabling or disabling a module shows straight away.
 */
export async function syncCommands() {
  if (!client?.isReady()) return;

  for (const guild of client.guilds.cache.values()) {
    const body = [...modules.entries()]
      .filter(([name]) => isEnabledFor(guild.id, name))
      .flatMap(([, m]) => [...m.commands.values(), ...m.contextCommands.values()])
      .map((c) => c.data.toJSON());

    // Skip servers whose command list has not changed since the last upload.
    const hash = createHash('sha1').update(JSON.stringify(body)).digest('hex');
    if (commandHashes.get(guild.id) === hash) continue;

    try {
      await client.rest.put(Routes.applicationGuildCommands(env.clientId, guild.id), { body });
      commandHashes.set(guild.id, hash);
      log.info(`Registered ${body.length} command(s) in ${guild.name}`);
    } catch (error) {
      log.error(`Could not register commands in ${guild.name}`, { error });
    }
  }
}

/** Tells the website which modules exist, their settings defaults and the available text packs. */
export async function reportModules() {
  const moduleList = [...modules.values()].map((m) => ({
    name: m.def.name,
    description: m.def.description,
    dependencies: m.def.dependencies ?? [],
    defaults: config.defaults.get(m.def.name) ?? {},
  }));

  await api.put('/modules', {
    modules: moduleList,
    failed: Object.fromEntries(failed),
    textPacks: availablePacks(),
  });
}
