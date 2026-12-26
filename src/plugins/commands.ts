import { readdir } from 'node:fs/promises';
import type { Context, Plugin } from '../core/kernel.js';
import type { ChatClient, IncomingMessage, Outgoing } from '../core/message.js';
import type { Store } from '../core/store.js';

export interface Services {
  client: ChatClient;
  store: Store;
}

export interface CommandContext extends Context, Services {
  message: IncomingMessage;
  /** Palavras depois do nome do comando. */
  args: string[];
  /** Tudo depois do nome, com espaços e quebras de linha preservados. */
  input: string;
  prefix: string;
  /** Todos os comandos registrados, para menus de ajuda. */
  commands: Command[];
  /** Pergunta e espera a próxima mensagem da mesma pessoa. `null` se o tempo acabar. */
  ask(question: Outgoing, seconds?: number): Promise<IncomingMessage | null>;
}

export interface Command {
  name: string;
  aliases?: string[];
  description?: string;
  ownerOnly?: boolean;
  groupOnly?: boolean;
  /** Só administradores do grupo. Implica `groupOnly`. */
  adminOnly?: boolean;
  /** O bot precisa ser administrador. Implica `groupOnly`. */
  botAdminOnly?: boolean;
  /** Intervalo mínimo entre usos da mesma pessoa, em segundos. */
  cooldown?: number;
  run(context: CommandContext): Promise<void>;
}

/** Textos que o bot envia sozinho. */
const replies = {
  groupOnly: 'Esse comando só funciona em grupos.',
  adminOnly: 'Esse comando é só para administradores.',
  botAdminOnly: 'Preciso ser administradora para fazer isso.',
  cooldown: (seconds: number) => `Espere ${seconds}s para usar de novo.`,
  failed: 'Algo deu errado ao executar esse comando.',
};

export interface ParsedCommand {
  prefix: string;
  name: string;
  args: string[];
  input: string;
}

export function parse(text: string, prefixes: string[]): ParsedCommand | null {
  const prefix = prefixes.find((p) => text.startsWith(p));
  if (prefix === undefined) return null;
  const match = /^(\S+)\s*([\s\S]*)$/.exec(text.slice(prefix.length).trimStart());
  if (!match) return null;
  const input = match[2]!.trim();
  return { prefix, name: match[1]!.toLowerCase(), args: input ? input.split(/\s+/) : [], input };
}

type Waiter = (message: IncomingMessage | null) => void;

const overlaps = (a: string[], b: string[]): boolean => a.some((id) => b.includes(id));

export class CommandRegistry {
  readonly #commands = new Map<string, Command>();
  readonly #waiting = new Map<string, Waiter>();
  readonly #cooldowns = new Map<string, number>();

  constructor(private readonly services: Services) {}

  add(command: Command): void {
    for (const name of [command.name, ...(command.aliases ?? [])]) {
      const key = name.toLowerCase();
      if (this.#commands.has(key)) throw new Error(`Comando repetido: ${key}`);
      this.#commands.set(key, command);
    }
  }

  list(): Command[] {
    return [...new Set(this.#commands.values())];
  }

  /** Libera quem está esperando resposta. */
  close(): void {
    for (const resolve of [...this.#waiting.values()]) resolve(null);
  }

  async dispatch(message: IncomingMessage, context: Context): Promise<void> {
    if (message.fromMe && !context.config.selfCommands) return;

    const parsed = parse(message.text, context.config.prefixes);
    const command = parsed ? this.#commands.get(parsed.name) : undefined;

    // Uma conversa em andamento recebe a mensagem, a menos que seja outro comando.
    const waiter = this.#waiting.get(this.#conversation(message));
    if (waiter) {
      waiter(command ? null : message);
      if (!command) return;
    }
    if (!parsed || !command || !(await this.#allowed(command, message, context))) return;

    try {
      await command.run({
        ...context,
        ...this.services,
        ...parsed,
        message,
        commands: this.list(),
        ask: (question, seconds) => this.#ask(message, question, seconds),
      });
    } catch (error) {
      context.logger.error(`Erro em "${command.name}"`, error);
      await message.reply(replies.failed);
    }
  }

  async #allowed(command: Command, message: IncomingMessage, { config }: Context): Promise<boolean> {
    const isOwner = message.fromMe || overlaps(message.senderIds, config.owners);
    if (command.ownerOnly && !isOwner) return false;

    if (command.groupOnly || command.adminOnly || command.botAdminOnly) {
      if (!message.isGroup) return this.#deny(message, replies.groupOnly);
    }
    if (command.adminOnly || command.botAdminOnly) {
      const group = await this.services.client.group(message.chatId);
      const isAdmin = group.members.some((m) => m.isAdmin && overlaps(m.ids, message.senderIds));
      if (command.adminOnly && !isAdmin && !isOwner) return this.#deny(message, replies.adminOnly);
      if (command.botAdminOnly && !group.botIsAdmin) return this.#deny(message, replies.botAdminOnly);
    }

    if (command.cooldown && !isOwner) {
      const key = `${command.name}:${message.senderIds[0]}`;
      const left = (this.#cooldowns.get(key) ?? 0) - Date.now();
      if (left > 0) return this.#deny(message, replies.cooldown(Math.ceil(left / 1000)));
      this.#cooldowns.set(key, Date.now() + command.cooldown * 1000);
    }
    return true;
  }

  async #deny(message: IncomingMessage, reason: string): Promise<false> {
    await message.reply(reason);
    return false;
  }

  #conversation(message: IncomingMessage): string {
    return `${message.chatId}|${message.senderIds[0]}`;
  }

  async #ask(message: IncomingMessage, question: Outgoing, seconds = 60): Promise<IncomingMessage | null> {
    const key = this.#conversation(message);
    this.#waiting.get(key)?.(null);

    const answer = new Promise<IncomingMessage | null>((resolve) => {
      const finish: Waiter = (reply) => {
        clearTimeout(timer);
        this.#waiting.delete(key);
        resolve(reply);
      };
      const timer = setTimeout(() => finish(null), seconds * 1000);
      this.#waiting.set(key, finish);
    });

    await message.reply(question);
    return answer;
  }
}

/** Registra o `export default` de cada arquivo da pasta e das subpastas. Nomes com `_` são ignorados. */
async function loadCommands(registry: CommandRegistry, folder: URL): Promise<void> {
  const entries = await readdir(folder, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  for (const entry of entries) {
    if (entry.name.startsWith('_')) continue;
    if (entry.isDirectory()) {
      await loadCommands(registry, new URL(`${entry.name}/`, folder));
    } else if (/\.(ts|js)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      const module = (await import(new URL(entry.name, folder).href)) as { default?: Command };
      if (!module.default) throw new Error(`${entry.name} precisa de um "export default".`);
      registry.add(module.default);
    }
  }
}

export function commandsPlugin(services: Services): Plugin {
  const registry = new CommandRegistry(services);
  let unsubscribe: (() => void) | undefined;

  return {
    name: 'commands',
    async start(context) {
      await loadCommands(registry, new URL('../commands/', import.meta.url));
      context.logger.info(`${registry.list().length} comando(s) carregado(s)`);
      unsubscribe = context.events.on('message', (message) => registry.dispatch(message, context));
    },
    stop() {
      unsubscribe?.();
      registry.close();
    },
  };
}
