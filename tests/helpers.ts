import type { Config } from '../src/core/config.js';
import { EventBus } from '../src/core/event-bus.js';
import type { ChatClient, IncomingMessage, Outgoing } from '../src/core/message.js';
import { createStore } from '../src/core/store.js';

export const config: Config = {
  botName: 'Íris',
  prefixes: ['!'],
  owners: ['1'],
  pairingPhone: '',
  selfCommands: false,
  maxMediaMB: 1,
};

export const context = { config, events: new EventBus(), logger: { info() {}, error() {} } };

export const client: ChatClient = {
  send: async () => {},
  group: async () => ({
    name: 'grupo',
    botIsAdmin: false,
    members: [{ jid: '2@lid', ids: ['2'], isAdmin: true }],
  }),
  updateMembers: async () => {},
};

export const services = (folder?: string) => ({ client, store: createStore(folder) });

/** Mensagem falsa que guarda o que o comando respondeu. */
export function fakeMessage(text: string, extra: Partial<IncomingMessage> = {}) {
  const sent: Outgoing[] = [];
  const message: IncomingMessage = {
    id: 'm',
    chatId: 'chat',
    senderJid: '2@lid',
    senderIds: ['2'],
    senderName: 'Ana',
    isGroup: false,
    fromMe: false,
    text,
    mentions: [],
    reply: async (content) => void sent.push(content),
    react: async () => {},
    ...extra,
  };
  return { message, sent };
}
