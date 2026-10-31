import { loadConfig } from './config';
import { createApp } from './lyvely';

const env = loadConfig();
const app = await createApp(env).start({ port: env.port });
console.log(`Lyvely listening on http://localhost:${app.address.port}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.stop().then(() => process.exit(0)));
}
