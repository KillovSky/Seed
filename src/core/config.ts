import { readFile } from 'node:fs/promises';

export interface Config {
  botName: string;
  prefixes: string[];
  /** Números com acesso aos comandos `ownerOnly`, com código do país. */
  owners: string[];
  /** Preencha para parear por código em vez de QR Code. */
  pairingPhone: string;
  /** Executa também os comandos escritos pelo próprio número do bot. */
  selfCommands: boolean;
  /** Maior arquivo que os comandos podem baixar. */
  maxMediaMB: number;
}

const defaults: Config = {
  botName: 'Íris',
  prefixes: ['!'],
  owners: [],
  pairingPhone: '',
  selfCommands: false,
  maxMediaMB: 16,
};

export async function loadConfig(path = 'config.json'): Promise<Config> {
  try {
    return { ...defaults, ...(JSON.parse(await readFile(path, 'utf8')) as Partial<Config>) };
  } catch (cause) {
    throw new Error(`Não foi possível ler ${path}. Copie config.example.json para começar.`, { cause });
  }
}
