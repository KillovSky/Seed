import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { WASocket } from 'baileys';
import { createStore } from '../src/core/store.js';
import { CommandRegistry, parse } from '../src/plugins/commands.js';
import { createSender, toMessage } from '../src/whatsapp/message.js';
import { config, context, fakeMessage, services } from './helpers.js';

test('parse preserva as quebras de linha em input', () => {
  assert.deepEqual(parse('!Nota um\ndois', ['!']), {
    prefix: '!',
    name: 'nota',
    args: ['um', 'dois'],
    input: 'um\ndois',
  });
  assert.equal(parse('oi', ['!']), null);
});

test('restrições de dono, grupo, admin e intervalo', async () => {
  const registry = new CommandRegistry(services());
  let runs = 0;
  const run = async () => void runs++;
  registry.add({ name: 'dono', ownerOnly: true, run });
  registry.add({ name: 'admin', adminOnly: true, run });
  registry.add({ name: 'botadmin', botAdminOnly: true, run });
  registry.add({ name: 'lento', cooldown: 60, run });

  const send = async (text: string, extra = {}) => {
    const { message, sent } = fakeMessage(text, extra);
    await registry.dispatch(message, context);
    return sent;
  };
  await send('!dono');
  await send('!dono', { senderIds: ['1'] });
  await send('!admin');
  await send('!admin', { isGroup: true });
  await send('!botadmin', { isGroup: true });
  await send('!lento');
  const [warning] = await send('!lento');

  assert.equal(runs, 3);
  assert.match(String(warning), /Espere/);
});

test('mensagens próprias só rodam com selfCommands', async () => {
  const registry = new CommandRegistry(services());
  let runs = 0;
  registry.add({ name: 'x', ownerOnly: true, run: async () => void runs++ });
  const { message } = fakeMessage('!x', { fromMe: true, senderIds: ['9'] });

  await registry.dispatch(message, context);
  await registry.dispatch(message, { ...context, config: { ...config, selfCommands: true } });
  assert.equal(runs, 1);
});

test('ask recebe a próxima mensagem da mesma pessoa', async () => {
  const registry = new CommandRegistry(services());
  let answer = '';
  registry.add({
    name: 'quiz',
    run: async ({ ask }) => void (answer = (await ask('Quanto é 2+2?'))?.text ?? 'sem resposta'),
  });

  const running = registry.dispatch(fakeMessage('!quiz').message, context);
  await new Promise((resolve) => setImmediate(resolve));
  await registry.dispatch(fakeMessage('5', { senderIds: ['3'] }).message, context);
  await registry.dispatch(fakeMessage('4').message, context);
  await running;
  assert.equal(answer, '4');
});

test('atualizações simultâneas não se perdem', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'seed-'));
  const store = createStore(folder);
  await Promise.all(Array.from({ length: 20 }, () => store.update('n', 0, (n) => n + 1)));
  assert.equal(await store.get('n', 0), 20);
  await assert.rejects(store.get('../fora', 0));
  await rm(folder, { recursive: true });
});

test('o bot ignora o que ele mesmo enviou, mas lê o que o dono digitou', async () => {
  const ids: string[] = [];
  const socket = {
    user: { id: '9:1@s.whatsapp.net' },
    sendMessage: async (_: string, __: unknown, options: { messageId: string }) => void ids.push(options.messageId),
  } as unknown as WASocket;
  const sender = createSender(() => socket);
  await sender.send('5@s.whatsapp.net', '!eco');

  const raw = (id: string) => ({
    key: { id, remoteJid: '5@s.whatsapp.net', fromMe: true },
    message: { conversation: '!eco' },
  });
  assert.equal(toMessage(socket, sender, raw(ids[0]!), 1), null);
  assert.deepEqual(toMessage(socket, sender, raw('digitada'), 1)?.senderIds, ['9']);
});
