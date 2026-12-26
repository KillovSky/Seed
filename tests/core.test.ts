import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Config } from '../src/core/config.js';
import { EventBus } from '../src/core/event-bus.js';
import { Kernel, type Plugin } from '../src/core/kernel.js';
import { CommandRegistry } from '../src/plugins/commands.js';

const config: Config = {
  botName: 'Íris',
  prefixes: ['!'],
  owners: ['1'],
  pairingPhone: '',
  selfCommands: false,
  maxMediaMB: 1,
};

test('o kernel respeita as dependências', async () => {
  const order: string[] = [];
  const plugin = (name: string, dependencies: string[] = []): Plugin => ({
    name,
    dependencies,
    start: () => void order.push(name),
  });
  await new Kernel(config, new EventBus()).register(plugin('b', ['a'])).register(plugin('a')).start();
  assert.deepEqual(order, ['a', 'b']);
});

