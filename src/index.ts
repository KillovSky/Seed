import { loadConfig } from './core/config.js';
import { EventBus } from './core/event-bus.js';
import { Kernel } from './core/kernel.js';
import { createStore } from './core/store.js';
import { commandsPlugin } from './plugins/commands.js';
import { whatsappPlugin } from './plugins/whatsapp.js';

const config = await loadConfig();
const whatsapp = whatsappPlugin();
const services = { client: whatsapp.client, store: createStore() };

const kernel = new Kernel(config, new EventBus()).register(commandsPlugin(services)).register(whatsapp);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void kernel.stop().finally(() => process.exit(0));
  });
}

console.log(`\n  ${config.botName} Seed\n`);
await kernel.start();
