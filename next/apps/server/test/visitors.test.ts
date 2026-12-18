import { createTestDatabase } from '@lyvely/core/testing';
import type { LyvelyConfig } from '@lyvely/core/server';
import { afterAll, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { createClient, signUp } from './helpers';

const apps: { stop(): Promise<void> }[] = [];
afterAll(async () => {
  await Promise.all(apps.map((app) => app.stop()));
});

async function start(config: LyvelyConfig) {
  const app = await createApp({
    env: { NODE_ENV: 'test' },
    config,
    database: await createTestDatabase(),
  }).start({ port: 0 });
  apps.push(app);
  return `http://127.0.0.1:${app.address.port}`;
}

async function publicWorkspace(baseUrl: string, handle: string) {
  const alice = await signUp(baseUrl, `${handle}-owner`);
  const group = await alice.rpc.workspaces.create({ name: handle, handle, visibility: 'visitor' });
  await alice.rpc.messages.create({ wid: group.id, data: { text: 'hello visitors' } });
  return group.id;
}

it('keeps public workspaces closed to visitors unless enabled', async () => {
  const baseUrl = await start({});
  const wid = await publicWorkspace(baseUrl, 'closed-public');
  const { rpc: visitor } = createClient(baseUrl);
  await expect(visitor.workspaces.get({ wid })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(visitor.content.stream({ wid })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  expect(await visitor.app.config()).toMatchObject({ visitors: { enabled: false } });
});

it('lets visitors read public workspaces when enabled, but not others', async () => {
  const baseUrl = await start({ visitors: { enabled: true } });
  const wid = await publicWorkspace(baseUrl, 'open-public');
  const alice = await signUp(baseUrl, 'open-private-owner');
  const { rpc: visitor } = createClient(baseUrl);

  expect(await visitor.workspaces.get({ wid })).toMatchObject({ role: 'visitor' });
  // Content is only visible to members by default, so a public workspace can still show visitors an empty stream.
  expect((await visitor.content.stream({ wid })).models).toEqual([]);
  await expect(visitor.workspaces.get({ wid: alice.workspace.id })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
  await expect(visitor.messages.create({ wid, data: { text: 'spam' } })).rejects.toMatchObject({
    code: 'UNAUTHORIZED',
  });
});

it('limits visitors to the listed handles', async () => {
  const baseUrl = await start({ visitors: { enabled: true, handles: ['listed-public'] } });
  const listed = await publicWorkspace(baseUrl, 'listed-public');
  const unlisted = await publicWorkspace(baseUrl, 'unlisted-public');
  const { rpc: visitor } = createClient(baseUrl);
  expect(await visitor.workspaces.get({ wid: listed })).toMatchObject({ handle: 'listed-public' });
  await expect(visitor.workspaces.get({ wid: unlisted })).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
