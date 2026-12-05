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

interface LoadedModule {
  def: ModuleDefinition;
  dir: string;
  ctx: ModuleContext;
  commands: Map<string, CommandDefinition>;
  contextCommands: Map<string, ContextCommandDefinition>;
  buttons: Map<string, ButtonDefinition>;
  modals: Map<string, ModalDefinition>;
  listeners: Array<{ event: keyof ClientEvents; once: boolean; fn: (...args: unknown[]) => void }>;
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

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => (f.endsWith('.ts') || f.endsWith('.js')) && !f.endsWith('.d.ts'))
    .map((f) => join(dir, f));
}

async function importDefault(file: string, bust: boolean): Promise<unknown> {
  const url = pathToFileURL(file).href + (bust ? `?v=${++importVersion}` : '');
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

/** Folder names under modules/ that contain a module.ts. */
function discover(): Map<string, string> {
  const found = new Map<string, string>();
  if (!existsSync(MODULES_DIR)) return found;
  for (const entry of readdirSync(MODULES_DIR)) {
    const dir = join(MODULES_DIR, entry);
    if (statSync(dir).isDirectory() && existsSync(join(dir, 'module.ts'))) found.set(entry, dir);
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

export async function loadAll(discordClient: Client) {
  client = discordClient;
  const dirs = discover();
  const defs = new Map<string, ModuleDefinition>();
  const dirByName = new Map<string, string>();

  for (const [folder, dir] of dirs) {
    try {
      const def = (await importDefault(join(dir, 'module.ts'), false)) as ModuleDefinition | undefined;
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
  log.info(`Loaded ${modules.size} module(s): ${[...modules.keys()].join(', ')}${failed.size ? ` · failed: ${[...failed.keys()].join(', ')}` : ''}`);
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
    def, dir, ctx: makeContext(name),
    commands: new Map(), contextCommands: new Map(), buttons: new Map(), modals: new Map(),
    listeners: [], tasks: [], timers: [],
  };

  try {
    // Settings defaults ship with the module; live values come from the website.
    const examplePath = join(dir, 'config.example.json');
    config.defaults.set(name, existsSync(examplePath) ? (JSON.parse(readFileSync(examplePath, 'utf8')) as Record<string, unknown>) : {});
    loadModulePacks(name, dir);

    for (const folder of KNOWN_FOLDERS) {
      for (const file of tsFiles(join(dir, folder))) {
        const exported = await importDefault(file, bust);
        register(loaded, folder, file, exported);
      }
    }

    // Folders another module has claimed, such as twitch/.
    for (const entry of readdirSync(dir)) {
      const sub = join(dir, entry);
      if (!statSync(sub).isDirectory() || IGNORED_FOLDERS.has(entry) || (KNOWN_FOLDERS as readonly string[]).includes(entry)) continue;
      const claim = folderHandlers.get(entry);
      if (!claim) {
        log.warn(`${name}: no module handles the ${entry}/ folder, skipped`);
        continue;
      }
      for (const file of tsFiles(sub)) {
        await claim.handler({ module: name, path: file, exported: await importDefault(file, bust) });
      }
    }

    for (const [folder, handler] of Object.entries(def.folders ?? {})) folderHandlers.set(folder, { owner: name, handler });

    if (def.setup) await def.setup(loaded.ctx);
    modules.set(name, loaded);
    failed.delete(name);
    startListenersAndTasks(loaded);
    return true;
  } catch (error) {
    failed.set(name, error instanceof Error ? error.message : String(error));
    log.error(`Module ${name} failed to load and is disabled for this run`, { error });
    stopListenersAndTasks(loaded);
    unloadModulePacks(name);
    return false;
  }
}

function register(m: LoadedModule, folder: (typeof KNOWN_FOLDERS)[number], file: string, exported: unknown) {
  const where = relative(MODULES_DIR, file);
  const def = exported as { kind?: string } | undefined;
  const expected = { commands: 'command', context: 'context', buttons: 'button', modals: 'modal', events: 'event', tasks: 'task' }[folder];
  if (def?.kind !== expected) {
    log.warn(`${where}: expected a default export made with define${expected[0]!.toUpperCase()}${expected.slice(1)}(), skipped`);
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
      const fn = (...args: unknown[]) =>
        void runSafe(m.def.name, `event ${e.event}`, () => (e.execute as (ctx: ModuleContext, ...a: unknown[]) => unknown)(m.ctx, ...args));
      m.listeners.push({ event: e.event, once: e.once ?? false, fn });
      break;
    }
    case 'tasks':
      m.tasks.push(exported as TaskDefinition);
      break;
  }
}

function startListenersAndTasks(m: LoadedModule) {
  for (const { event, once, fn } of m.listeners) {
    if (once) client.once(event, fn as never);
    else client.on(event, fn as never);
  }
  for (const t of m.tasks) {
    const run = () => void runSafe(m.def.name, `task ${t.name}`, () => (api.paused ? undefined : t.run(m.ctx)));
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

async function unloadModule(name: string) {
  const m = modules.get(name);
  if (!m) return;
  stopListenersAndTasks(m);
  if (m.def.teardown) await runSafe(name, 'teardown', () => m.def.teardown!(m.ctx));
  for (const [folder, claim] of folderHandlers) if (claim.owner === name) folderHandlers.delete(folder);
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
    const def = (await importDefault(join(dir, 'module.ts'), true)) as ModuleDefinition;
    const ok = await loadModule(def, dir, true);
    await syncCommands();
    return ok ? { ok } : { ok, error: failed.get(name) };
  } catch (error) {
    failed.set(name, error instanceof Error ? error.message : String(error));
    return { ok: false, error: failed.get(name) };
  }
}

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

/**
 * Registers slash and context commands per server, containing only the modules enabled there.
 * Server commands update instantly, so enabling or disabling a module shows straight away.
 */
export async function syncCommands() {
  if (!client?.isReady()) return;
  for (const guild of client.guilds.cache.values()) {
    const body = [...modules.entries()]
      .filter(([name]) => isEnabledFor(guild.id, name))
      .flatMap(([, m]) => [...m.commands.values(), ...m.contextCommands.values()].map((c) => c.data.toJSON()));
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
  await api.put('/modules', {
    modules: [...modules.values()].map((m) => ({
      name: m.def.name,
      description: m.def.description,
      dependencies: m.def.dependencies ?? [],
      defaults: config.defaults.get(m.def.name) ?? {},
    })),
    failed: Object.fromEntries(failed),
    textPacks: availablePacks(),
  });
}
