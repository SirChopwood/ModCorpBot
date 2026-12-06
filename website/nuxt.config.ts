import { existsSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { writeDevWranglerConfig } from './config/dev-wrangler';

const isDev = process.env.NODE_ENV !== 'production';

// `nuxt dev` only reads .env, while wrangler and deployed Workers use .dev.vars / secrets.
// Load .dev.vars in development so one file holds the local secrets for both.
if (isDev && existsSync('.dev.vars')) {
  process.loadEnvFile('.dev.vars');
}

const devWranglerConfig = isDev ? writeDevWranglerConfig() : undefined;

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['nuxt-auth-utils', 'nitro-cloudflare-dev', '@nuxt/image'],

  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },

  // Bindings and flags live in wrangler.jsonc. The durable preset adds one Durable Object that
  // holds live WebSocket connections (score overlays, panels); see server/routes/_ws.ts.
  nitro: {
    preset: 'cloudflare_durable',
    experimental: { websocket: true },
    cloudflareDev: { configPath: devWranglerConfig },
  },

  // Each value can be set with an environment variable, shown on the right (see .dev.vars.example).
  runtimeConfig: {
    botApiKey: '', //           NUXT_BOT_API_KEY: shared with the bot's API_KEY
    discordBotToken: '', //     NUXT_DISCORD_BOT_TOKEN: lets the site read members' roles
    ownerDiscordIds: '', //     NUXT_OWNER_DISCORD_IDS: comma-separated, always pass every permission
    oauth: {
      discord: { clientId: '', clientSecret: '' }, // NUXT_OAUTH_DISCORD_CLIENT_ID / _SECRET
      twitch: { clientId: '', clientSecret: '' }, //  NUXT_OAUTH_TWITCH_CLIENT_ID / _SECRET
    },
    // NUXT_APP_SECRET seals sign-in cookies (read by nuxt-auth-utils).
  },

  routeRules: {
    '/overlay/**': {
      appLayout: "overlay"
    }
  },

  devtools: { enabled: false },
});
