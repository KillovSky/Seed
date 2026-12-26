import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Armazenamento em arquivos JSON, um por chave. Para trocar por um banco de dados, implemente
 * esta mesma interface.
 */
export interface Store {
  get<T>(key: string, fallback: T): Promise<T>;
  /** Lê, transforma e grava sem que outra atualização da mesma chave se intrometa. */
  update<T>(key: string, fallback: T, change: (current: T) => T): Promise<T>;
}

export function createStore(folder = 'data'): Store {
  const queues = new Map<string, Promise<unknown>>();

  const file = (key: string): string => {
    if (!/^[\w.-]+$/.test(key) || key.startsWith('.')) throw new Error(`Chave inválida: ${key}`);
    return join(folder, `${key}.json`);
  };

  async function get<T>(key: string, fallback: T): Promise<T> {
    try {
      return JSON.parse(await readFile(file(key), 'utf8')) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return structuredClone(fallback);
      throw error;
    }
  }

  function update<T>(key: string, fallback: T, change: (current: T) => T): Promise<T> {
    const run = async (): Promise<T> => {
      const next = change(await get(key, fallback));
      await mkdir(folder, { recursive: true });
      // Grava em um temporário e renomeia, para uma queda não deixar o arquivo pela metade.
      await writeFile(`${file(key)}.tmp`, JSON.stringify(next));
      await rename(`${file(key)}.tmp`, file(key));
      return next;
    };
    const task = (queues.get(key) ?? Promise.resolve()).then(run, run);
    queues.set(key, task);
    return task;
  }

  return { get, update };
}
