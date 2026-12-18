import { fileURLToPath } from 'node:url';
import { createTestDatabase } from '@lyvely/core/testing';
import { test as base } from '@playwright/test';
import { preview } from 'vite';
import { createApp } from '../../server/src/lyvely';
import { createClient } from '../../server/test/helpers';

export const adminEmail = 'admin@lyvely.test';

async function startServer(verifyEmail: boolean, port: number) {
  const origin = `http://127.0.0.1:${port}`;
  const mails: { to: string; text: string }[] = [];
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config: {
      appUrl: origin,
      allowedOrigins: [origin],
      auth: { verifyEmail },
      admins: [adminEmail],
    },
    database: await createTestDatabase(),
    mailTransport: { send: async (mail) => void mails.push(mail) },
  }).start({ port: 0, host: '127.0.0.1' });
  const api = `http://127.0.0.1:${app.address.port}`;
  try {
    const web = await preview({
      root: fileURLToPath(new URL('../../web', import.meta.url)),
      build: { outDir: '../e2e/dist' },
      preview: {
        host: '127.0.0.1',
        port,
        strictPort: true,
        proxy: { '/rpc': api, '/avatars': api, '/ws': { target: api, ws: true } },
      },
    });
    return {
      origin,
      client: () => createClient(api).rpc,
      messages: (email: string) => mails.filter((mail) => mail.to === email),
      async close() {
        await web.close();
        await app.stop();
      },
    };
  } catch (error) {
    await app.stop();
    throw error;
  }
}

export type Server = Awaited<ReturnType<typeof startServer>>;

export const test = base.extend<{}, { verifyEmail: boolean; server: Server }>({
  verifyEmail: [false, { option: true, scope: 'worker' }],
  server: [
    async ({ verifyEmail }, use, worker) => {
      const server = await startServer(verifyEmail, 4173 + worker.parallelIndex);
      try {
        await use(server);
      } finally {
        await server.close();
      }
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ server }, use) => use(server.origin),
});
