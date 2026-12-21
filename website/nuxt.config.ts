import { existsSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import { writeDevWranglerConfig } from './config/dev-wrangler';

const isDev = process.env.NODE_ENV !== 'production';

if (isDev && existsSync('.dev.vars')) {
  process.loadEnvFile('.dev.vars');
}

const devWranglerConfig = isDev ? writeDevWranglerConfig() : undefined;

export default defineNuxtConfig({
  compatibilityDate: '2026-12-01',
  modules: ['nuxt-auth-utils', 'nitro-cloudflare-dev', '@nuxt/image', '@nuxt/icon/module', 'nuxt-og-image'],

  // Link preview images, drawn on request by Satori from components/OgImage/*.satori.vue.
  ogImage: {
    cacheMaxAgeSeconds: 60 * 5,
  },

  css: ['~/assets/css/main.css'],
  vite: { plugins: [tailwindcss()] },

  nitro: {
    preset: 'cloudflare_durable',
    experimental: { websocket: true },
    cloudflareDev: { configPath: devWranglerConfig },
  },

  runtimeConfig: {
    botApiKey: '',
    discordBotToken: '',
    ownerDiscordIds: '',
    oauth: {
      discord: { clientId: '', clientSecret: '' },
      twitch: { clientId: '', clientSecret: '' },
    },
    session: {
      maxAge: 60 * 60 * 24 * 30, // 30 days
    },
  },

  routeRules: {
    '/overlay/**': {
      appLayout: "overlay"
    }
  },

  devtools: { enabled: false },
});
