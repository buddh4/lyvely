import { createApp } from './lyvely';

const app = await createApp().start();
console.log(`Lyvely listening on http://localhost:${app.address.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.stop().then(() => process.exit(0)));
}
