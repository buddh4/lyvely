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

it('lets users create group workspaces by default and reports their global permissions', async () => {
  const { baseUrl } = await start();
  const alice = await signUp(baseUrl, 'global-alice');
  expect(await alice.rpc.account.get()).toMatchObject({
    role: 'user',
    globalPermissions: ['workspaces.create-group'],
  });
  await expect(
    alice.rpc.workspaces.create({ name: 'Team', handle: 'global-team' })
  ).resolves.toMatchObject({ type: 'group' });
});

it('moves a global permission to another role through the configuration', async () => {
  const { app, baseUrl } = await start({ permissions: { 'workspaces.create-group': 'admin' } });
  const bob = await signUp(baseUrl, 'global-bob');
  expect(await bob.rpc.account.get()).toMatchObject({ globalPermissions: [] });
  await expect(
    bob.rpc.workspaces.create({ name: 'Team', handle: 'bob-team' })
  ).rejects.toMatchObject({ code: 'FORBIDDEN' });

  await app.db.execute(`UPDATE users SET role = 'admin' WHERE id = '${bob.user.id}'`);
  expect(await bob.rpc.account.get()).toMatchObject({
    role: 'admin',
    globalPermissions: [
      'workspaces.create-group',
      'users.manage',
      'workspaces.create-organization',
    ],
  });
  await expect(
    bob.rpc.workspaces.create({ name: 'Team', handle: 'bob-team' })
  ).resolves.toMatchObject({ type: 'group' });
});

it('fails to start with permission settings it cannot apply', async () => {
  const create = (permissions: LyvelyConfig['permissions']) =>
    createApp({
      env: { NODE_ENV: 'test' },
      config: { permissions },
      database: 'postgres://localhost/unused',
    });

  expect(() => create({ 'unknown.permission': 'admin' })).toThrow(
    'permissions.unknown.permission: not a permission'
  );
  // Content roles are no global roles.
  expect(() => create({ 'workspaces.create-group': 'author' })).toThrow(
    "permissions.workspaces.create-group: can't be granted"
  );
  expect(() => create({ 'tags.manage': 'admin', 'content.write': 'author' })).not.toThrow();
});

it('changes the defaults of workspace and content permissions through the configuration', async () => {
  const { baseUrl } = await start({
    permissions: { 'content.write': 'member', 'messages.create': 'guest' },
  });
  const alice = await signUp(baseUrl, 'defaults-alice');
  const bob = await signUp(baseUrl, 'defaults-bob');
  const { id: wid } = await alice.rpc.workspaces.create({ name: 'Team', handle: 'defaults-team' });
  await alice.rpc.workspaces.setMember({ wid, email: 'defaults-bob@lyvely.test', role: 'member' });
  const message = await alice.rpc.messages.create({ wid, data: { text: 'by alice' } });

  await bob.rpc.messages.update({ wid, cid: message.id, data: { text: 'by bob' } });
  expect(await alice.rpc.workspaces.get({ wid })).toMatchObject({
    contentPermissions: { 'content.write': 'member' },
  });
  const { permissions } = await alice.rpc.workspaces.settings({ wid });
  expect(permissions.find(({ id }) => id === 'messages.create')).toMatchObject({ role: 'guest' });
});
