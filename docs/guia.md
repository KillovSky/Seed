# Criando o seu bot com a Seed

[English version](guide.en.md)

1. [Preparação](#1-preparação)
2. [Usando o seu próprio número](#2-usando-o-seu-próprio-número)
3. [Primeiro comando](#3-primeiro-comando)
4. [O que chega em um comando](#4-o-que-chega-em-um-comando)
5. [Opções de um comando](#5-opções-de-um-comando)
6. [Menu de ajuda](#6-menu-de-ajuda)
7. [Conversas em várias etapas](#7-conversas-em-várias-etapas)
8. [Mídia](#8-mídia)
9. [Grupos](#9-grupos)
10. [Guardando dados](#10-guardando-dados)
11. [Plugins](#11-plugins)
12. [Testes](#12-testes)
13. [Colocando no ar](#13-colocando-no-ar)
14. [Problemas comuns](#14-problemas-comuns)

## 1. Preparação

Você precisa do Node.js 22.12 ou superior e de um número de WhatsApp para o bot.

```bash
npm install
cp config.example.json config.json
npm run dev
```

O `npm run dev` reinicia quando um arquivo importado muda. Um comando **novo** exige parar com `Ctrl+C` e iniciar de novo.

| Campo do `config.json` | Para que serve |
|---|---|
| `botName` | Nome do bot |
| `prefixes` | Caracteres que iniciam um comando |
| `owners` | Números com acesso total, só dígitos, com código do país |
| `pairingPhone` | Número do bot, para parear por código. Vazio usa o QR Code |
| `selfCommands` | Executa os comandos escritos pelo próprio número |
| `maxMediaMB` | Maior arquivo que um comando pode baixar |

## 2. Usando o seu próprio número

Com `"selfCommands": true`, o bot lê o que você digita no celular pareado e responde na mesma conversa. Essas mensagens têm `fromMe: true` e contam como do dono. As respostas do próprio bot são sempre ignoradas, então ele não entra em loop.

Com a opção desligada, os comandos vindos do seu número não rodam. Os plugins continuam recebendo essas mensagens: confira `message.fromMe` se isso importar.

## 3. Primeiro comando

Cada arquivo em `src/commands/` exporta um comando. Subpastas também são lidas, e nomes iniciados por `_` são ignorados, o que serve para código auxiliar.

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

## 4. O que chega em um comando

| Propriedade | Conteúdo |
|---|---|
| `text` | Texto ou legenda |
| `chatId` | Conversa de origem |
| `senderJid`, `senderIds` | Endereço e identificadores de quem enviou |
| `senderName` | Nome de exibição |
| `isGroup`, `fromMe` | Onde e por quem foi escrita |
| `mentions` | Endereços mencionados |
| `attachment` | Arquivo anexado, com `type`, `mimetype`, `size` e `download()` |
| `quoted` | Mensagem respondida, com `text`, `senderJid` e `attachment` |
| `reply(…)` | Responde com texto ou mídia |
| `react(emoji)` | Reage com um emoji |

Além de `message`, o comando recebe `args`, `input` (o texto inteiro depois do nome), `prefix`, `commands`, `ask`, `client`, `store`, `config` e `logger`.

## 5. Opções de um comando

| Opção | Efeito |
|---|---|
| `aliases` | Outros nomes |
| `description` | Texto para o menu de ajuda |
| `ownerOnly` | Só o dono; os demais são ignorados |
| `groupOnly` | Só em grupos |
| `adminOnly` | Só administradores do grupo |
| `botAdminOnly` | Exige que o bot seja administrador |
| `cooldown` | Intervalo em segundos entre usos da mesma pessoa |

Se `run` lançar um erro, ele vai para o terminal e a pessoa recebe um aviso genérico. Os textos automáticos ficam em `replies`, em `src/plugins/commands.ts`.

## 6. Menu de ajuda

```ts
// src/commands/ajuda.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'ajuda',
  aliases: ['menu'],
  description: 'Lista os comandos',
  async run({ message, commands, prefix }) {
    const lines = commands
      .filter((command) => !command.ownerOnly)
      .map((command) => `${prefix}${command.name} ${command.description ?? ''}`.trim());
    await message.reply(lines.join('\n'));
  },
} satisfies Command;
```

## 7. Conversas em várias etapas

`ask` envia uma pergunta e espera a próxima mensagem da mesma pessoa naquela conversa. Devolve `null` se o tempo acabar ou se ela chamar outro comando.

```ts
// src/commands/cadastro.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'cadastro',
  cooldown: 10,
  async run({ message, ask }) {
    const name = await ask('Qual é o seu nome?');
    if (!name) return void (await message.reply('Cadastro cancelado.'));

    const age = await ask('Quantos anos você tem?', 30);
    const years = Number(age?.text);
    if (!age || !Number.isInteger(years) || years < 1) return void (await message.reply('Idade inválida.'));

    await message.reply(`Pronto, ${name.text}!`);
  },
} satisfies Command;
```

## 8. Mídia

`reply` e `client.send` aceitam texto, `image`, `video`, `audio`, `sticker` e `document`. A origem é um `Buffer` ou `{ url }`. Não use uma URL digitada por qualquer pessoa: o servidor faria o download por ela, inclusive de endereços da sua rede interna.

```ts
// src/commands/info.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'info',
  description: 'Descreve a mídia enviada ou respondida',
  async run({ message }) {
    const file = message.attachment ?? message.quoted?.attachment;
    if (!file) return void (await message.reply('Envie ou responda um arquivo com o comando.'));

    await message.react('⏳');
    const data = await file.download();
    await message.reply(`Tipo: ${file.type}\nTamanho: ${data.length} bytes`);
  },
} satisfies Command;
```

Figurinhas precisam estar em WebP e mensagens de voz em OGG/Opus. A Seed não converte formatos; acrescente `sharp` ou `ffmpeg` se precisar.

## 9. Grupos

```ts
// src/commands/remover.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'remover',
  adminOnly: true,
  botAdminOnly: true,
  async run({ message, client }) {
    if (message.mentions.length === 0) return void (await message.reply('Mencione quem deve sair.'));

    await client.updateMembers(message.chatId, message.mentions, 'remove');
    await message.reply('Feito.');
  },
} satisfies Command;
```

## 10. Guardando dados

`store` grava um JSON por chave na pasta `data/`. Use `update` para alterar: ele impede que duas mensagens simultâneas se sobrescrevam. Para usar um banco de dados, implemente a interface `Store` e passe a sua versão em `src/index.ts`.

```ts
// src/commands/contador.ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'contador',
  async run({ message, store }) {
    const person = message.senderIds[0] ?? 'unknown';
    const all = await store.update<Record<string, number>>('counter', {}, (current) => ({
      ...current,
      [person]: (current[person] ?? 0) + 1,
    }));
    const total = all[person];
    await message.reply(`Você usou este comando ${total} vez(es).`);
  },
} satisfies Command;
```

## 11. Plugins

Use um plugin quando algo precisa rodar sem um comando. Ele recebe o que precisa como argumento.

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
        client.send(chatId, 'Bom dia!').catch((error: unknown) => logger.error('Falha ao enviar o aviso', error));
      }, 24 * 60 * 60 * 1000);
    },
    stop() {
      clearInterval(timer);
    },
  };
}
```

Registre em `src/index.ts`, depois de criar `services`:

```ts
import { dailyPlugin } from './plugins/daily.js';

kernel.register(dailyPlugin(whatsapp.client, '123456789@g.us'));
```

Use `dependencies` quando um plugin precisar de outro. Tudo o que o `start` abrir, o `stop` deve fechar. Um envio feito antes da conexão lança um erro, então trate-o.

## 12. Testes

`tests/helpers.ts` traz uma mensagem falsa e um contexto, então não é preciso WhatsApp.

```ts
// tests/ping.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import ping from '../src/commands/ping.js';
import { CommandRegistry } from '../src/plugins/commands.js';
import { context, fakeMessage, services } from './helpers.js';

test('ping responde pong', async () => {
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

## 13. Colocando no ar

```bash
npm ci
npm run build
node dist/index.js
```

Rode sempre a partir da pasta do projeto, onde ficam `config.json`, `auth/` e `data/`. Para manter o bot rodando:

```bash
npm install -g pm2
pm2 start dist/index.js --name my-bot
pm2 save
```

Nunca publique `config.json`, `auth/` ou `data/`, e faça cópia das duas pastas. Quem tiver `auth/` controla a conta. O WhatsApp pode restringir contas automatizadas, porque a biblioteca usada não é oficial.

## 14. Problemas comuns

| Sintoma | O que fazer |
|---|---|
| O bot não responde aos seus comandos | Ligue `selfCommands` ou escreva de outro número |
| Comando `ownerOnly` ignorado | Registre `message.senderIds` no terminal e use um deles em `owners` |
| `Sessão encerrada` | Apague a pasta `auth/` e pareie de novo |
| `Não foi possível ler config.json` | Copie o `config.example.json` e confira o JSON |
| `Comando repetido` | Dois arquivos usam o mesmo nome ou apelido |
