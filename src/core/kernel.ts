import type { Config } from './config.js';
import type { EventBus } from './event-bus.js';
import { createLogger, type Logger } from './logger.js';

export interface Context {
  config: Config;
  events: EventBus;
  logger: Logger;
}

export interface Plugin {
  name: string;
  /** Plugins que precisam iniciar antes deste. */
  dependencies?: string[];
  start(context: Context): void | Promise<void>;
  stop?(): void | Promise<void>;
}

export class Kernel {
  readonly #plugins = new Map<string, Plugin>();
  #started: Plugin[] = [];

  constructor(
    private readonly config: Config,
    private readonly events: EventBus,
  ) {}

  register(plugin: Plugin): this {
    if (this.#plugins.has(plugin.name)) throw new Error(`Plugin repetido: ${plugin.name}`);
    this.#plugins.set(plugin.name, plugin);
    return this;
  }

  async start(): Promise<void> {
    for (const plugin of this.#sorted()) {
      const { config, events } = this;
      await plugin.start({ config, events, logger: createLogger(plugin.name) });
      this.#started.push(plugin);
    }
  }

  /** Encerra na ordem inversa da inicialização. */
  async stop(): Promise<void> {
    for (const plugin of this.#started.reverse()) await plugin.stop?.();
    this.#started = [];
  }

  #sorted(): Plugin[] {
    const order: Plugin[] = [];
    const visiting = new Set<string>();
    const visit = (name: string): void => {
      const plugin = this.#plugins.get(name);
      if (!plugin) throw new Error(`Dependência não registrada: ${name}`);
      if (order.includes(plugin)) return;
      if (visiting.has(name)) throw new Error(`Dependência circular em: ${name}`);
      visiting.add(name);
      plugin.dependencies?.forEach(visit);
      order.push(plugin);
    };
    for (const name of this.#plugins.keys()) visit(name);
    return order;
  }
}
