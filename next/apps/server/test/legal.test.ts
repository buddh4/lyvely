import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { createClient } from './helpers';

let app: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>;
let rpc: ReturnType<typeof createClient>['rpc'];

beforeAll(async () => {
  app = await createApp({
    env: { NODE_ENV: 'test' },
    config: {
      modules: {
        legal: {
          sections: {
            imprint: {
              label: 'Imprint',
              version: '1',
              content: '# Imprint',
              locales: { de: { label: 'Impressum', version: '1', content: '# Impressum' } },
            },
            privacy: { label: 'Privacy', version: '2', url: 'https://example.com/privacy' },
          },
        },
      },
    },
    database: await createTestDatabase(),
  }).start({ port: 0 });
  rpc = createClient(`http://127.0.0.1:${app.address.port}`).rpc;
});
afterAll(async () => {
  await app?.stop();
});

it('lists the configured pages with the powered-by link, in the requested language', async () => {
  const sections = await rpc.legal.sections({ locale: 'de-at' });
  expect(sections).toEqual([
    { id: 'imprint', label: 'Impressum', version: '1' },
    { id: 'privacy', label: 'Privacy', version: '2', url: 'https://example.com/privacy' },
    { id: 'powered-by', label: 'Powered by lyvely', version: '1.0', url: 'https://www.lyvely.app' },
  ]);
});

it('returns the content of a page and fails for unknown ones', async () => {
  expect(await rpc.legal.details({ id: 'imprint' })).toMatchObject({
    label: 'Imprint',
    content: '# Imprint',
    format: 'markdown',
  });
  await expect(rpc.legal.details({ id: 'terms' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
});

it('rejects invalid configuration on start', async () => {
  const start = async () =>
    createApp({
      env: { NODE_ENV: 'test' },
      config: { modules: { legal: { sections: { x: { label: 'X' } } } } },
      database: await createTestDatabase(),
    });
  await expect(start()).rejects.toThrow('modules.legal');
});
