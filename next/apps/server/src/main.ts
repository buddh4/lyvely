import { createApp } from './lyvely';

const app = await createApp().start();
app.platform.log.info(`Lyvely listening on port ${app.address.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.stop().then(() => process.exit(0)));
}
