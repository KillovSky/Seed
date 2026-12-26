# Seed

**Português** · [English](README.en.md)

A base mínima da [Íris](https://github.com/KillovSky/Iris): conecta ao WhatsApp, recebe mensagens e
despacha comandos. Não vem com nenhum comando, para você criar o seu bot a partir daqui. Já traz
conversas em etapas, mídia, ações de grupo, restrições por comando, armazenamento e resposta aos
comandos do próprio número.

## Começando

Requer Node.js 22.12 ou superior.

```bash
npm install
cp config.example.json config.json
npm start
```

Edite o `config.json` antes de iniciar. O QR Code aparece no terminal; para parear por código,
preencha `pairingPhone` com o número do bot.
Com `"selfCommands": true`, ele também responde o que você digita nesse número. A sessão fica na pasta `auth/`, que não deve ser
compartilhada.

## Estrutura

```
src/
  index.ts        registra os plugins e inicia
  core/           kernel, eventos, configuração e log
  whatsapp/       tradução entre o Baileys e os contratos do núcleo
  plugins/        conexão com o WhatsApp e despacho de comandos
  commands/       seus comandos
```

## Novo comando

Crie um arquivo em `src/commands/`, por exemplo `ola.ts`:

```ts
import type { Command } from '../plugins/commands.js';

export default {
  name: 'ola',
  async run({ message }) {
    await message.reply('Olá!');
  },
} satisfies Command;
```

Reinicie e envie `!ola`. Use `ownerOnly: true` para limitar um comando aos números em `owners`.

## Novo plugin

Um plugin tem `name`, `start` e, se precisar, `dependencies` e `stop`. Registre-o em `src/index.ts`:

```ts
import type { Plugin } from '../core/kernel.js';

export const loggerPlugin: Plugin = {
  name: 'message-log',
  start({ events, logger }) {
    events.on('message', (message) => logger.info(message.text));
  },
};
```

## Guia completo

O [guia](docs/guia.md) vai do primeiro comando à publicação: argumentos, dados, plugins, mídia, testes
e problemas comuns.

## Licença

[MIT](LICENSE)
