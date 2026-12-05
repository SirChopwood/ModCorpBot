# Writing a module

A module is a folder in `modules/`. The bot finds it on start; nothing is listed by hand.

```
modules/my-module/
  module.ts              name, description, dependencies
  config.example.json    settings and their defaults (optional)
  commands/              one slash command per file
  context/               right-click menu commands
  buttons/               buttons and select menus
  modals/                modal form submissions
  events/                Discord events (message sent, member joined, ...)
  tasks/                 jobs that repeat on a timer
  locales/               seasonal text packs for this module (CSV)
```

Copy `modules/core/` to see working examples of each kind.

## module.ts

```ts
import { defineModule } from '../../src/sdk.ts';

export default defineModule({
  name: 'my-module',
  description: 'What it does, in one line.',
  dependencies: [],          // e.g. ['twitch'] if it needs the Twitch module
});
```

## A command

```ts
import { SlashCommandBuilder } from 'discord.js';
import { defineCommand, reply, __ } from '../../../src/sdk.ts';

export default defineCommand({
  data: new SlashCommandBuilder().setName('hello').setDescription('Say hello'),
  permission: 'my-module.hello',   // leave out to let everyone use it
  async execute(interaction, ctx) {
    await reply(interaction, 'success', { body: __('Hello, %1!', interaction.user.displayName) });
  },
});
```

## Buttons and custom IDs

Custom IDs look like `module:name:arg1:arg2`. A button with ID `my-module:vote:42` runs `buttons/vote.ts` (the file whose `name` is `vote`) with `args = ['42']`.

## Replies

Use `reply(interaction, template, options)`. Templates: `info`, `success`, `error`, `confirm`, `list`, `card`, `board`, `progress`. For a layout no template covers, build a `ContainerBuilder` yourself and send it with `replyRaw`.

Replies are private (ephemeral) by default. Only something meant as a public display should be public: post it to a channel with `channel.send`, or pass `{ ephemeral: false }`. A handler still busy after 2 seconds is deferred privately, so a button handler that edits its own message with `interaction.update` must do so before any slow work.

## Text

Wrap every user-facing string in `__('...')`. Seasonal packs replace it by matching the exact English text.

## Settings

List settings and defaults in `config.example.json`. Admins edit them on the website. Read them with `ctx.settings(interaction.guildId)`.

## Permissions

Pick a key per action, such as `my-module.manage`. Admins grant keys to roles, users or groups on the website. `my-module.*` grants every key in the module. Server administrators and the owners in `.env` always pass.

## Errors

You do not need try/catch. If a handler throws, the user gets a friendly error with a reference code, and the full error goes to the log.
