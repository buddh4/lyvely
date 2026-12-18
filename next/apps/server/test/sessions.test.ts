import { once } from 'node:events';
import { createTestDatabase } from '@lyvely/core/testing';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../src/lyvely';
import { accountStatusWithCookie, createClient, openSync, signUp, withTimeout } from './helpers';

const env = { NODE_ENV: 'test' };
let database: Awaited<ReturnType<typeof createTestDatabase>>;
let app: Awaited<ReturnType<ReturnType<typeof createApp>['start']>>;
let baseUrl: string;
beforeAll(async () => {
  database = await createTestDatabase();
  app = await createApp({ env, database }).start({ port: 0 });
  baseUrl = `http://127.0.0.1:${app.address.port}`;
});
afterAll(async () => {
  await app?.stop();
});

it('rejects WebSocket logout without closing the socket or revoking the cookie', async () => {
  const alice = await signUp(baseUrl, 'ws-logout');
  const { ws, rpc } = await alice.connect();
  try {
    await expect(rpc.auth.logout()).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    expect(await rpc.auth.me()).toMatchObject({ id: alice.user.id });
    expect(await alice.rpc.auth.me()).toMatchObject({ id: alice.user.id });
  } finally {
    ws.terminate();
  }
});

it.each(['reset', 'disable'])(
  'closes local sessions on %s without database notifications',
  async (action) => {
    const adminName = `local-admin-${action}`;
    let mailText = '';
    const local = await createApp({
      env,
      config: { admins: [`${adminName}@lyvely.test`] },
      database: {
        ...database,
        listen: async () => async () => {},
        close: async () => {},
      },
      mailTransport: {
        send: async (mail) => {
          mailText = mail.text;
        },
      },
    }).start({ port: 0 });
    const url = `http://127.0.0.1:${local.address.port}`;
    try {
      const alice = await signUp(url, `local-alice-${action}`);
      const first = await alice.connect();
      const second = createClient(url);
      await second.rpc.auth.login({ email: alice.user.email, password: 'correct-horse-battery' });
      const stream = await second.rpc.live.user();
      expect((await stream.next()).value).toMatchObject({ kind: 'live.ready' });
      const closed = once(first.ws, 'close');

      if (action === 'reset') {
        await alice.rpc.auth.sendPasswordReset({ email: alice.user.email });
        const token = new URL(mailText.match(/http\S+/)![0]).searchParams.get('t')!;
        const input = { token, password: 'a-new-password' };
        await expect(first.rpc.auth.resetPassword(input)).rejects.toMatchObject({
          code: 'BAD_REQUEST',
        });
        expect(await first.rpc.auth.me()).toMatchObject({ id: alice.user.id });
        await expect(alice.rpc.auth.resetPassword(input)).resolves.toBeUndefined();
      } else {
        const admin = await signUp(url, adminName);
        const result = await admin.rpc.users.setDisabled({ uid: alice.user.id, disabled: true });
        expect(result).toMatchObject({ id: alice.user.id, disabled: true });
        expect(result).not.toHaveProperty('revokedSessionIds');
      }

      await withTimeout(closed, 3000);
      expect((await withTimeout(stream.next(), 3000)).done).toBe(true);
      expect(await second.rpc.auth.me()).toBeNull();
    } finally {
      await local.stop();
    }
  }
);

it('evicts the oldest active session only when a new sign-in exceeds 20 sessions', async () => {
  // Local eviction must work even when the PostgreSQL listener is disconnected.
  const local = await createApp({
    env,
    database: { ...database, listen: async () => async () => {}, close: async () => {} },
  }).start({ port: 0 });
  const url = `http://127.0.0.1:${local.address.port}`;
  try {
    const bob = await signUp(url, 'cap-bob');
    const alice = await signUp(url, 'cap-alice');
    const credentials = { email: alice.user.email, password: 'correct-horse-battery' };
    const devices = Array.from({ length: 19 }, () => createClient(url));
    for (const device of devices) {
      await device.rpc.auth.login(credentials);
    }
    const { ws, rpc } = await alice.connect();
    await openSync(rpc);
    const closed = once(ws, 'close');

    // Replacing a newer session at capacity must leave the oldest session alone.
    const current = devices.at(-1)!;
    const previous = current.jar.header();
    await current.rpc.auth.login(credentials);
    expect(await accountStatusWithCookie(url, previous)).toBe(401);
    expect(await rpc.auth.me()).toMatchObject({ id: alice.user.id });

    const fresh = createClient(url);
    await fresh.rpc.auth.login(credentials);
    await withTimeout(closed, 3000);
    expect(await alice.rpc.auth.me()).toBeNull();
    for (const device of [...devices, fresh]) {
      expect(await device.rpc.auth.me()).toMatchObject({ id: alice.user.id });
    }
    expect(await bob.rpc.auth.me()).toMatchObject({ id: bob.user.id });
  } finally {
    await local.stop();
  }
});

it('replaces only the current sign-in on reauthentication and account switching', async () => {
  const alice = await signUp(baseUrl, 'replace-alice');
  const bob = await signUp(baseUrl, 'replace-bob');
  const other = createClient(baseUrl);
  const credentials = { email: alice.user.email, password: 'correct-horse-battery' };
  await other.rpc.auth.login(credentials);

  const original = alice.jar.header();
  await expect(
    alice.rpc.auth.login({ ...credentials, password: 'wrong-password' })
  ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  expect(await alice.rpc.auth.me()).toMatchObject({ id: alice.user.id });
  await alice.rpc.auth.login(credentials);
  expect(await accountStatusWithCookie(baseUrl, original)).toBe(401);
  expect(await alice.rpc.auth.me()).toMatchObject({ id: alice.user.id });

  const previous = alice.jar.header();
  const socket = await alice.connect();
  try {
    await openSync(socket.rpc);
    const closed = once(socket.ws, 'close');
    await alice.rpc.auth.login({ ...credentials, email: bob.user.email });
    await withTimeout(closed, 3000);
    expect(await accountStatusWithCookie(baseUrl, previous)).toBe(401);
    expect(await alice.rpc.auth.me()).toMatchObject({ id: bob.user.id });
    expect(await other.rpc.auth.me()).toMatchObject({ id: alice.user.id });
    expect(await bob.rpc.auth.me()).toMatchObject({ id: bob.user.id });
  } finally {
    socket.ws.terminate();
  }
});

it('revokes the previous cookie when registration signs the browser in immediately', async () => {
  const { rpc, jar } = await signUp(baseUrl, 'before-register');
  const previous = jar.header();
  const user = await rpc.auth.register({
    email: 'after-register@lyvely.test',
    password: 'correct-horse-battery',
    displayName: 'New user',
  });
  expect(await accountStatusWithCookie(baseUrl, previous)).toBe(401);
  expect(await rpc.auth.me()).toMatchObject({ id: user.id });
});

it('rejects the upgrade if logout wins the race between session lookup and tracking', async () => {
  const alice = await signUp(baseUrl, 'session-handshake');
  const connections = app.platform.sessionConnections;
  const attach = connections.attach.bind(connections);
  const tracking = vi.spyOn(connections, 'attach').mockImplementationOnce(async (...args) => {
    await alice.rpc.auth.logout();
    return attach(...args);
  });
  const ws = new WebSocket(`${baseUrl.replace('http', 'ws')}/ws`, {
    headers: { cookie: alice.jar.header() },
  });
  const opened = vi.fn();
  ws.on('open', opened);
  ws.on('error', () => {
    /* Expected disconnect before the handshake completes. */
  });
  try {
    await withTimeout(new Promise<void>((resolve) => ws.once('close', () => resolve())), 3000);
    expect(tracking).toHaveBeenCalledOnce();
    expect(opened).not.toHaveBeenCalled();
    expect(await alice.rpc.auth.me()).toBeNull();
  } finally {
    tracking.mockRestore();
    ws.terminate();
  }
});

it('tracks a socket once and still authenticates each live RPC', async () => {
  const alice = await signUp(baseUrl, 'session-queries');
  const tracking = vi.spyOn(app.platform.sessionConnections, 'attach');
  const select = vi.spyOn(app.db, 'select');
  const { ws, rpc } = await alice.connect();
  try {
    expect(select).toHaveBeenCalledTimes(2); // Cookie lookup and post-registration revalidation.
    select.mockClear();
    const events = await rpc.live.user();
    expect((await events.next()).value).toMatchObject({ kind: 'live.ready' });
    expect(select).toHaveBeenCalledOnce();
    await openSync(rpc);
    const workspace = await rpc.live.workspace({ wid: alice.workspace.id });
    expect((await workspace.next()).value).toMatchObject({ kind: 'live.ready' });
    expect(tracking).toHaveBeenCalledOnce();

    const closed = once(ws, 'close');
    await alice.rpc.auth.logout();
    await withTimeout(closed, 3000);
    await expect.poll(() => app.platform.live.topicCount).toBe(0);
    await expect.poll(() => app.platform.liveSync.sessionCount).toBe(0);
  } finally {
    select.mockRestore();
    tracking.mockRestore();
    ws.terminate();
  }
});

it('revokes the cookie and all its sockets on logout while retaining an independent sign-in', async () => {
  const alice = await signUp(baseUrl, 'session-alice');
  const cookie = alice.jar.header();
  expect(cookie).toMatch(/^lyvely_session=[A-Za-z0-9_-]{43}$/);
  const other = createClient(baseUrl);
  await other.rpc.auth.login({ email: alice.user.email, password: 'correct-horse-battery' });
  expect(other.jar.header()).not.toBe(cookie);

  const first = await alice.connect();
  const second = await alice.connect();
  try {
    const sync = await openSync(first.rpc);
    await expect(
      other.rpc.live.unsubscribe({ sessionId: sync.sessionId, key: 'other' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const closed = Promise.all([once(first.ws, 'close'), once(second.ws, 'close')]);
    await alice.rpc.auth.logout();
    await withTimeout(closed, 3000);
    expect(await accountStatusWithCookie(baseUrl, cookie)).toBe(401);
    expect(await other.rpc.auth.me()).toMatchObject({ id: alice.user.id });
    await expect.poll(() => app.platform.liveSync.sessionCount).toBe(0);
  } finally {
    first.ws.terminate();
    second.ws.terminate();
  }
});

it('ends HTTP event streams on another server when a session is revoked', async () => {
  const peer = await createApp({ env, database: { ...database, close: async () => {} } }).start({
    port: 0,
  });
  const alice = await signUp(baseUrl, 'session-peer');
  const remote = `http://127.0.0.1:${peer.address.port}`;
  const streams = await Promise.all(
    ['user', 'workspace', 'sync'].map(async (name) => {
      const response = await alice.jar.fetch(
        new Request(`${remote}/rpc/live/${name}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-csrf-token': 'orpc' },
          body: JSON.stringify({ json: name === 'workspace' ? { wid: alice.workspace.id } : null }),
        })
      );
      expect(response.status).toBe(200);
      const reader = response.body!.getReader();
      expect((await reader.read()).done).toBe(false);
      return reader;
    })
  );
  try {
    await alice.rpc.auth.logout();
    await withTimeout(
      Promise.all(
        streams.map(async (reader) => {
          while (!(await reader.read()).done) {
            // Drain snapshots that were already in transit.
          }
        })
      ),
      3000
    );
    expect(peer.platform.liveSync.sessionCount).toBe(0);
    expect(peer.platform.live.topicCount).toBe(0);
  } finally {
    await Promise.all(streams.map((reader) => reader.cancel()));
    await peer.stop();
  }
});

it('expires a live socket and rejects its cookie without waiting for cleanup', async () => {
  const short = await createApp({
    env,
    database: { ...database, close: async () => {} },
    config: { auth: { sessionTtlSeconds: 2 } },
  }).start({ port: 0 });
  try {
    const alice = await signUp(`http://127.0.0.1:${short.address.port}`, 'session-short');
    const { ws, rpc } = await alice.connect();
    await openSync(rpc);
    await withTimeout(once(ws, 'close'), 5000);
    expect(await alice.rpc.auth.me()).toBeNull();
  } finally {
    await short.stop();
  }
});
