# Building your own bot with Seed

[Versão em português](guia.md)

1. [Setup](#1-setup)
2. [Using your own number](#2-using-your-own-number)
3. [First command](#3-first-command)
4. [What a command receives](#4-what-a-command-receives)
5. [Command options](#5-command-options)
6. [Help menu](#6-help-menu)
7. [Multi-step conversations](#7-multi-step-conversations)
8. [Media](#8-media)
9. [Groups](#9-groups)
10. [Storing data](#10-storing-data)
11. [Plugins](#11-plugins)
12. [Tests](#12-tests)
13. [Going live](#13-going-live)
14. [Common problems](#14-common-problems)

## 1. Setup

You need Node.js 22.12 or newer and a WhatsApp number for the bot. Log messages and automatic replies in the Seed are in Portuguese; change them as you make it yours.

```bash
npm install
cp config.example.json config.json
npm run dev
```

`npm run dev` restarts when an imported file changes. A **new** command needs a manual restart: press `Ctrl+C` and start again.

| `config.json` field | Purpose |
|---|---|
| `botName` | Bot name |
| `prefixes` | Characters that start a command |
| `owners` | Numbers with full access, digits only, with country code |
| `pairingPhone` | The bot’s number, to pair with a code. Empty uses a QR code |
| `selfCommands` | Runs commands typed by the bot’s own number |
| `maxMediaMB` | Largest file a command may download |

## 2. Using your own number

With `"selfCommands": true`, the bot reads what you type on the paired phone and answers in the same chat. Those messages have `fromMe: true` and count as the owner’s. The bot’s own replies are always ignored, so it cannot loop.

With the option off, commands from your number do not run. Plugins still receive those messages: check `message.fromMe` if that matters.

## 3. First command

Each file in `src/commands/` exports one command. Subfolders are read too, and names starting with `_` are skipped, which suits helper code.

```ts
// src/commands/ping.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'ping',
  aliases: ['p'],
  async run({ message }) {
    await message.reply('pong');
  },
} satisfies Command;
```

## 4. What a command receives

| Property | Content |
|---|---|
| `text` | Text or caption |
| `chatId` | Chat it came from |
| `senderJid`, `senderIds` | Sender’s address and identifiers |
| `senderName` | Display name |
| `isGroup`, `fromMe` | Where it was written and by whom |
| `mentions` | Mentioned addresses |
| `attachment` | Attached file, with `type`, `mimetype`, `size` and `download()` |
| `quoted` | Replied-to message, with `text`, `senderJid` and `attachment` |
| `reply(…)` | Replies with text or media |
| `react(emoji)` | Reacts with an emoji |

Besides `message`, a command receives `args`, `input` (all the text after the name), `prefix`, `commands`, `ask`, `client`, `store`, `config` and `logger`.

## 5. Command options

| Option | Effect |
|---|---|
| `aliases` | Other names |
| `description` | Text for the help menu |
| `ownerOnly` | Owner only; others are ignored |
| `groupOnly` | Groups only |
| `adminOnly` | Group admins only |
| `botAdminOnly` | The bot must be an admin |
| `cooldown` | Seconds between uses by the same person |

If `run` throws, the error goes to the terminal and the person gets a generic notice. Automatic replies live in `replies`, in `src/plugins/commands.ts`.

## 6. Help menu

```ts
// src/commands/help.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'help',
  aliases: ['menu'],
  description: 'Lists the commands',
  async run({ message, commands, prefix }) {
    const lines = commands
      .filter((command) => !command.ownerOnly)
      .map((command) => `${prefix}${command.name} ${command.description ?? ''}`.trim());
    await message.reply(lines.join('\n'));
  },
} satisfies Command;
```

## 7. Multi-step conversations

`ask` sends a question and waits for the next message from the same person in that chat. It returns `null` if time runs out or they call another command.

```ts
// src/commands/signup.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'signup',
  cooldown: 10,
  async run({ message, ask }) {
    const name = await ask('What is your name?');
    if (!name) return void (await message.reply('Sign-up cancelled.'));

    const age = await ask('How old are you?', 30);
    const years = Number(age?.text);
    if (!age || !Number.isInteger(years) || years < 1) return void (await message.reply('Invalid age.'));

    await message.reply(`Done, ${name.text}!`);
  },
} satisfies Command;
```

## 8. Media

`reply` and `client.send` accept text, `image`, `video`, `audio`, `sticker` and `document`. The source is a `Buffer` or `{ url }`. Do not use a URL typed by just anyone: your server would download it for them, including addresses on your internal network.

```ts
// src/commands/info.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'info',
  description: 'Describes the media sent or replied to',
  async run({ message }) {
    const file = message.attachment ?? message.quoted?.attachment;
    if (!file) return void (await message.reply('Send or reply to a file with the command.'));

    await message.react('⏳');
    const data = await file.download();
    await message.reply(`Type: ${file.type}\nSize: ${data.length} bytes`);
  },
} satisfies Command;
```

Stickers must be WebP and voice notes OGG/Opus. The Seed does not convert formats; add `sharp` or `ffmpeg` if you need that.

## 9. Groups

```ts
// src/commands/kick.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'kick',
  adminOnly: true,
  botAdminOnly: true,
  async run({ message, client }) {
    if (message.mentions.length === 0) return void (await message.reply('Mention who should leave.'));

    await client.updateMembers(message.chatId, message.mentions, 'remove');
    await message.reply('Done.');
  },
} satisfies Command;
```

## 10. Storing data

`store` keeps one JSON file per key in `data/`. Use `update` to change it: it stops simultaneous messages from overwriting each other. To use a database, implement the `Store` interface and pass yours in `src/index.ts`.

```ts
// src/commands/counter.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'counter',
  async run({ message, store }) {
    const person = message.senderIds[0] ?? 'unknown';
    const all = await store.update<Record<string, number>>('counter', {}, (current) => ({
      ...current,
      [person]: (current[person] ?? 0) + 1,
    }));
    const total = all[person];
    await message.reply(`You used this command ${total} time(s).`);
  },
} satisfies Command;
```

## 11. Plugins

Use a plugin when something must run without a command. It receives what it needs as an argument.

```ts
// src/plugins/daily.ts
import type { Plugin } from '../core/kernel.js';
import type { ChatClient } from '../core/message.js';

export function dailyPlugin(client: ChatClient, chatId: string): Plugin {
  let timer: NodeJS.Timeout | undefined;

  return {
    name: 'daily',
    start({ logger }) {
      timer = setInterval(() => {
        client.send(chatId, 'Good morning!').catch((error: unknown) => logger.error('Could not send the notice', error));
      }, 24 * 60 * 60 * 1000);
    },
    stop() {
      clearInterval(timer);
    },
  };
}
```

Register it in `src/index.ts`, after creating `services`:

```ts
import { dailyPlugin } from './plugins/daily.js';

kernel.register(dailyPlugin(whatsapp.client, '123456789@g.us'));
```

Use `dependencies` when one plugin needs another. Whatever `start` opens, `stop` should close. Sending before the connection is up throws, so handle it.

## 12. Tests

`tests/helpers.ts` provides a fake message and a context, so no WhatsApp is needed.

```ts
// tests/ping.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ping from '../src/commands/ping.js';
import { CommandRegistry } from '../src/plugins/commands.js';
import { context, fakeMessage, services } from './helpers.js';

test('ping answers pong', async () => {
  const registry = new CommandRegistry(services());
  registry.add(ping);
  const { message, sent } = fakeMessage('!ping');
  await registry.dispatch(message, context);
  assert.deepEqual(sent, ['pong']);
});
```

```bash
npm run typecheck
npm test
```

## 13. Going live

```bash
npm ci
npm run build
node dist/index.js
```

Always run from the project folder, where `config.json`, `auth/` and `data/` live. To keep the bot running:

```bash
npm install -g pm2
pm2 start dist/index.js --name my-bot
pm2 save
```

Never publish `config.json`, `auth/` or `data/`, and back up both folders. Whoever has `auth/` controls the account. WhatsApp may restrict automated accounts, since the library used is unofficial.

## 14. Common problems

| Symptom | What to do |
|---|---|
| The bot ignores your own commands | Turn on `selfCommands` or write from another number |
| `ownerOnly` command ignored | Log `message.senderIds` and put one of them in `owners` |
| `Sessão encerrada` (logged out) | Delete `auth/` and pair again |
| `Não foi possível ler config.json` (cannot read config) | Copy `config.example.json` and check the JSON |
| `Comando repetido` (duplicate command) | Two files use the same name or alias |
