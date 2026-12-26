import { createLogger } from './logger.js';
import type { IncomingMessage } from './message.js';

/** Eventos conhecidos. Acrescente os seus aqui. */
export interface Events {
  message: IncomingMessage;
}

type Handler<T> = (payload: T) => void | Promise<void>;

export class EventBus {
  readonly #handlers = new Map<keyof Events, Set<Handler<never>>>();
  readonly #log = createLogger('events');

  /** Devolve a função que cancela a inscrição. */
  on<K extends keyof Events>(event: K, handler: Handler<Events[K]>): () => void {
    const set = this.#handlers.get(event) ?? new Set();
    this.#handlers.set(event, set.add(handler));
    return () => void set.delete(handler);
  }

  /** A falha de um ouvinte não afeta os demais. */
  async emit<K extends keyof Events>(event: K, payload: Events[K]): Promise<void> {
    const handlers = [...(this.#handlers.get(event) ?? [])] as Handler<Events[K]>[];
    const results = await Promise.allSettled(handlers.map(async (handler) => handler(payload)));
    for (const result of results) {
      if (result.status === 'rejected') this.#log.error(`Falha ao tratar "${event}"`, result.reason);
    }
  }
}
