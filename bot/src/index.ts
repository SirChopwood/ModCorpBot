import { Client, Events, GatewayIntentBits, Partials } from 'discord.js';
import { env } from './core/env.ts';
import { api } from './core/api.ts';
import { loadGlobalPacks } from './core/i18n.ts';
import { loadAll, reportModules, syncCommands } from './core/loader.ts';
import { log, setLogLevel } from './core/logger.ts';
import { routeInteraction } from './core/router.ts';
import { installProcessHandlers } from './core/safety.ts';
import { config } from './core/state.ts';

setLogLevel(env.logLevel);
installProcessHandlers();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    // GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    // GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel, Partials.Message],
});

/** Tells the website which servers the bot is in, so the admin panel can list them. */
async function reportGuilds() {
  const guilds = client.guilds.cache.map((g) => ({
    id: g.id,
    name: g.name,
    icon: g.iconURL(),
  }));

  await api.put('/guilds', guilds);
}

/** Loads config from the API, then tells the site what this bot has. Retries quietly while paused. */
async function connectToApi() {
  try {
    await reportModules();
    await reportGuilds();
    await config.load(); // emits 'changed', which registers commands
  } catch (error) {
    log.warn('Starting paused: the website API is not reachable yet', { error });
  }
}

// ───────────── Discord events ─────────────

client.once(Events.ClientReady, async (c) => {
  log.info(`Logged in as ${c.user.tag} in ${c.guilds.cache.size} server(s)`);

  await connectToApi();
  config.startPolling();
});

client.on(Events.InteractionCreate, (interaction) => void routeInteraction(interaction));

// Joined a server: tell the site, reload config, then register commands there.
client.on(Events.GuildCreate, () => {
  void reportGuilds()
    .then(() => config.load())
    .then(syncCommands)
    .catch(() => undefined);
});

client.on(Events.GuildDelete, () => {
  void reportGuilds().catch(() => undefined);
});

// ───────────── Config and API ─────────────

config.on('changed', () => void syncCommands());
api.on('resumed', () => void connectToApi());

// ───────────── Start ─────────────

loadGlobalPacks();
await loadAll(client);
await client.login(env.token);
