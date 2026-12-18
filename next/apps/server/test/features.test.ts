import { createTestDatabase } from '@lyvely/core/testing';
import type { LyvelyConfig } from '@lyvely/core/server';
import { afterAll, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { signUp } from './helpers';

const apps: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>[] = [];
afterAll(async () => {
  await Promise.all(apps.map((app) => app.stop()));
});

async function start(config: LyvelyConfig = {}) {
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config,
    database: await createTestDatabase(),
  }).start({ port: 0 });
  apps.push(app);
  return { app, baseUrl: `http://127.0.0.1:${app.address.port}` };
}

it('applies configured feature defaults, and hides features workspaces may not switch', async () => {
  const { baseUrl } = await start({
    features: { workspaces: { group: { disabled: ['tasks'], nonInstallable: ['tasks'] } } },
  });
  const alice = await signUp(baseUrl, 'features-alice');
  const { id: wid } = await alice.rpc.workspaces.create({ name: 'Team', handle: 'features-team' });

  expect((await alice.rpc.workspaces.get({ wid })).features).not.toContain('tasks');
  expect((await alice.rpc.workspaces.get({ wid: alice.workspace.id })).features).toContain('tasks');

  const { features } = await alice.rpc.workspaces.settings({ wid });
  expect(features.some(({ id }) => id === 'tasks')).toBe(false);
  expect(features.some(({ id }) => id === 'journals')).toBe(true);
  await expect(
    alice.rpc.workspaces.setFeature({ wid, feature: 'tasks', enabled: true })
  ).rejects.toMatchObject({
    code: 'BAD_REQUEST',
  });
  await expect(
    alice.rpc.tasks.create({ wid, data: { title: 'No tasks here' } } as never)
  ).rejects.toMatchObject({
    code: 'FORBIDDEN',
  });
});

it('lists the enabled global features in the app config', async () => {
  const { baseUrl } = await start();
  const alice = await signUp(baseUrl, 'features-config');
  expect(await alice.rpc.app.config()).toMatchObject({ features: [] });
});

it('fails to start with feature settings for unknown features', () => {
  expect(() =>
    createApp({
      env: { NODE_ENV: 'test' },
      config: { features: { global: { enabled: ['tasks'] } } },
      database: 'postgres://localhost/unused',
    })
  ).toThrow('features.global.enabled: "tasks" is not a global feature');
});
