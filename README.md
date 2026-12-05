# ModCorpBot

A modular Discord bot (`bot/`) and a Nuxt website on Cloudflare Workers (`website/`). They share no code and talk only through the website API.

| Folder | What it is | Runs on |
| --- | --- | --- |
| `bot/` | Discord.js v14 bot, TypeScript loaded by tsx | Pterodactyl NodeJS egg |
| `website/` | Nuxt + Nitro, D1, KV, R2, Durable Objects | Cloudflare Workers |

## Bot

```powershell
cd bot
npm install
copy .env.example .env   # then fill it in
npm start
```

The egg starts the root `index.js`, which forwards to `bot/index.js`. The root `npm install` also installs the bot's dependencies.

Add a feature by adding a folder under `bot/modules/`. Copy `bot/modules/core/` as a starting point; see `bot/modules/README.md`.

## Website

```powershell
cd website
npm install
copy .dev.vars.example .dev.vars   # then fill it in
npm run db:migrate:local
npm run dev
```

Deploy with `npm run deploy` after creating the D1 database, KV namespace and R2 bucket named in `wrangler.jsonc`.
