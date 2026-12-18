import { once } from 'node:events';
import { createTestDatabase } from '@lyvely/core/testing';
import { promoteAdmins, type LyvelyConfig } from '@lyvely/core/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/lyvely';
import { createClient, signUp, withTimeout } from './helpers';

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

describe('admins', () => {
  it('gives configured admins the admin role on sign-up and on start', async () => {
    const { app, baseUrl } = await start({ admins: ['Boss@lyvely.test'] });
    const boss = await signUp(baseUrl, 'boss');
    expect(await boss.rpc.account.get()).toMatchObject({ role: 'admin' });

    const later = await signUp(baseUrl, 'later');
    expect(await later.rpc.account.get()).toMatchObject({ role: 'user' });
    await promoteAdmins(app.db, ['later@lyvely.test']);
    expect(await later.rpc.account.get()).toMatchObject({ role: 'admin' });
  });
});

describe('user administration', () => {
  let baseUrl: string;
  let admin: Awaited<ReturnType<typeof signUp>>;
  beforeAll(async () => {
    ({ baseUrl } = await start({ admins: ['users-admin@lyvely.test'] }));
    admin = await signUp(baseUrl, 'users-admin');
  });

  it('lists users for admins only', async () => {
    const carol = await signUp(baseUrl, 'users-carol');
    expect(await admin.rpc.users.list({ query: 'users-carol' })).toEqual([
      expect.objectContaining({
        id: carol.user.id,
        role: 'user',
        disabled: false,
        emailVerified: true,
      }),
    ]);
    await expect(carol.rpc.users.list({})).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it("changes global roles, but not the actor's own", async () => {
    const dave = await signUp(baseUrl, 'users-dave');
    const erin = await signUp(baseUrl, 'users-erin');
    await admin.rpc.users.setRole({ uid: dave.user.id, role: 'moderator' });
    expect(await dave.rpc.account.get()).toMatchObject({ role: 'moderator' });

    await expect(
      admin.rpc.users.setRole({ uid: admin.user.id, role: 'user' })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    // users.manage is only granted to admins by default.
    await expect(
      dave.rpc.users.setRole({ uid: erin.user.id, role: 'moderator' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('disables accounts, which ends their sessions and sign-ins until re-enabled', async () => {
    const frank = await signUp(baseUrl, 'users-frank');
    const socket = await frank.connect();
    const events = await socket.rpc.live.user();
    await events.next();
    const closed = once(socket.ws, 'close');
    expect(await admin.rpc.users.setDisabled({ uid: frank.user.id, disabled: true })).toMatchObject(
      { disabled: true }
    );

    await withTimeout(closed, 3000);
    await expect(frank.rpc.account.get()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    const { rpc } = createClient(baseUrl);
    const credentials = { email: 'users-frank@lyvely.test', password: 'correct-horse-battery' };
    await expect(rpc.auth.login(credentials)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      data: { reason: 'account_disabled' },
    });

    await admin.rpc.users.setDisabled({ uid: frank.user.id, disabled: false });
    expect(await frank.rpc.auth.me()).toBeNull();
    await rpc.auth.login(credentials);
    expect(await rpc.account.get()).toMatchObject({ id: frank.user.id });
  });
});

describe('tokens', () => {
  it('signs tokens for one purpose that are never accepted as sessions', async () => {
    const { app, baseUrl } = await start();
    const { tokens } = app.platform;
    const token = await tokens.sign(
      'polls.close',
      { subject: 'poll-1', data: { reason: 'done' } },
      60
    );

    expect(await tokens.verify('polls.close', token)).toEqual({
      subject: 'poll-1',
      data: { reason: 'done' },
    });
    expect(await tokens.verify('polls.open', token)).toBeUndefined();
    expect(
      await tokens.verify('polls.close', await tokens.sign('polls.close', { subject: 'x' }, -1))
    ).toBeUndefined();

    const user = await signUp(baseUrl, 'tokens-user');
    const forged = await tokens.sign('session', { subject: user.user.id }, 60);
    const response = await fetch(`${baseUrl}/rpc/account/get`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': 'orpc',
        cookie: `lyvely_session=${forged}`,
      },
      body: '{}',
    });
    expect(response.status).toBe(401);
  });
});
