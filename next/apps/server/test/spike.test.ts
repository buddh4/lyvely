import { once } from 'node:events';
import { createTestDatabase } from '@lyvely/core/testing';
import { createApp } from '../src/lyvely';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALLOWED_ORIGIN,
  connectWs,
  createClient,
  openSync,
  signUp,
  startTestServer,
  subscribeWorkspace,
} from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;

beforeAll(async () => {
  server = await startTestServer();
});

afterAll(async () => {
  await server?.app.stop();
});

describe('auth', () => {
  it('registers, signs out and signs in again', async () => {
    const alice = await signUp(server.baseUrl, 'auth-alice');
    expect(await alice.rpc.auth.me()).toMatchObject({ email: 'auth-alice@lyvely.test' });
    expect(alice.workspace).toMatchObject({ type: 'user', role: 'owner', visibility: 'member' });

    await alice.rpc.auth.logout();
    expect(await alice.rpc.auth.me()).toBeNull();

    await expect(
      alice.rpc.auth.login({ email: 'auth-alice@lyvely.test', password: 'wrong-password' })
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', data: { reason: 'invalid_credentials' } });

    await alice.rpc.auth.login({
      email: 'AUTH-ALICE@lyvely.test',
      password: 'correct-horse-battery',
    });
    expect(await alice.rpc.auth.me()).toMatchObject({ id: alice.user.id });
  });

  it('signs out without a valid session', async () => {
    const alice = await signUp(server.baseUrl, 'logout-alice');
    await alice.rpc.auth.logout();
    await expect(alice.rpc.auth.logout()).resolves.toBeUndefined();

    const response = await fetch(`${server.baseUrl}/rpc/auth/logout`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-csrf-token': 'orpc',
        cookie: 'lyvely_session=not-a-valid-token',
      },
      body: '{"json":null}',
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('rejects a duplicate email', async () => {
    await signUp(server.baseUrl, 'auth-dup');
    await expect(signUp(server.baseUrl, 'auth-dup')).rejects.toMatchObject({
      code: 'CONFLICT',
      data: { reason: 'email_taken' },
    });
  });

  it('refuses registration unless the mode is public', async () => {
    const env = { NODE_ENV: 'test', LYVELY_REGISTRATION_MODE: 'none' };
    const closed = await createApp({ env, database: await createTestDatabase() }).start({
      port: 0,
    });
    try {
      await expect(
        signUp(`http://127.0.0.1:${closed.address.port}`, 'closed-alice')
      ).rejects.toMatchObject({
        code: 'FORBIDDEN',
        data: { reason: 'registration_closed' },
      });
    } finally {
      await closed.stop();
    }
  });

  it('rejects HTTP calls without the CSRF header', async () => {
    const call = (headers: Record<string, string>) =>
      fetch(`${server.baseUrl}/rpc/auth/me`, { method: 'POST', headers });

    expect((await call({})).status).toBe(403);
    expect((await call({ 'x-csrf-token': 'orpc' })).status).toBe(200);
  });
});

describe('messages', () => {
  it('runs generic CRUD with typed input and output', async () => {
    const alice = await signUp(server.baseUrl, 'crud-alice');
    // Groups start without a welcome message, so the stream holds only this test's content.
    const { id: wid } = await alice.rpc.workspaces.create({ name: 'Group', handle: 'crud-group' });

    const created = await alice.rpc.messages.create({ wid, data: { text: '  Hello  ' } });
    expect(created).toMatchObject({
      type: 'message',
      content: { text: 'Hello' },
      meta: { createdBy: alice.user.id },
    });
    expect(created.meta.createdAt).toBeInstanceOf(Date);

    const updated = await alice.rpc.messages.update({ wid, cid: created.id, data: { text: 'Hi' } });
    expect(updated.content.text).toBe('Hi');
    expect(await alice.rpc.messages.get({ wid, cid: created.id })).toMatchObject({
      content: { text: 'Hi' },
    });

    const second = await alice.rpc.messages.create({ wid, data: { text: 'Second' } });
    expect((await alice.rpc.messages.list({ wid })).map((m) => m.id)).toEqual([
      second.id,
      created.id,
    ]);
    expect((await alice.rpc.content.stream({ wid })).models.map((m) => m.id)).toEqual([
      second.id,
      created.id,
    ]);

    await alice.rpc.messages.delete({ wid, cid: created.id });
    await expect(alice.rpc.messages.get({ wid, cid: created.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('counts the replies of content', async () => {
    const alice = await signUp(server.baseUrl, 'reply-count-alice');
    const wid = alice.workspace.id;
    const parent = await alice.rpc.messages.create({ wid, data: { text: 'parent' } });
    expect(parent.meta.childCount).toBe(0);

    const first = await alice.rpc.messages.create({
      wid,
      parentId: parent.id,
      data: { text: 'first' },
    });
    await alice.rpc.messages.create({ wid, parentId: parent.id, data: { text: 'second' } });
    const counted = await alice.rpc.messages.get({ wid, cid: parent.id });
    expect(counted.meta.childCount).toBe(2);
    expect(counted.meta.updatedAt).toEqual(parent.meta.updatedAt);

    await alice.rpc.messages.delete({ wid, cid: first.id });
    await expect(alice.rpc.messages.delete({ wid, cid: first.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await alice.rpc.messages.get({ wid, cid: parent.id })).meta.childCount).toBe(1);
  });

  it('pages through the stream with a cursor, newest first', async () => {
    const alice = await signUp(server.baseUrl, 'stream-alice');
    // Groups start without a welcome message, so the stream holds only this test's content.
    const { id: wid } = await alice.rpc.workspaces.create({
      name: 'Group',
      handle: 'paging-group',
    });
    const texts = ['one', 'two', 'three', 'four', 'five'];
    for (const text of texts) {
      await alice.rpc.messages.create({ wid, data: { text } });
    }
    const textsOf = (page: { models: { content: { text: string | null } }[] }) =>
      page.models.map((m) => m.content.text);

    const first = await alice.rpc.content.stream({ wid, batchSize: 2 });
    expect(textsOf(first)).toEqual(['five', 'four']);
    expect(first.hasMore).toBe(true);

    const second = await alice.rpc.content.stream({ wid, batchSize: 2, state: first.state });
    expect(textsOf(second)).toEqual(['three', 'two']);
    const last = await alice.rpc.content.stream({ wid, batchSize: 2, state: second.state });
    expect(textsOf(last)).toEqual(['one']);
    expect(last.state.isEnd).toBe(true);

    expect(
      textsOf(await alice.rpc.content.stream({ wid, direction: 'head', state: last.state }))
    ).toEqual([]);
    await alice.rpc.messages.create({ wid, data: { text: 'six' } });
    await alice.rpc.messages.create({ wid, data: { text: 'seven' } });
    const head = await alice.rpc.content.stream({ wid, direction: 'head', state: last.state });
    expect(textsOf(head)).toEqual(['seven', 'six']);
    expect(
      textsOf(await alice.rpc.content.stream({ wid, direction: 'head', state: head.state }))
    ).toEqual([]);
  });

  it('validates input', async () => {
    const alice = await signUp(server.baseUrl, 'validate-alice');
    await expect(
      alice.rpc.messages.create({ wid: alice.workspace.id, data: { text: '   ' } })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  });
});

describe('permissions', () => {
  it('hides private workspaces from non-members and guests', async () => {
    const alice = await signUp(server.baseUrl, 'perm-alice');
    const bob = await signUp(server.baseUrl, 'perm-bob');
    const guest = createClient(server.baseUrl);

    await expect(bob.rpc.messages.list({ wid: alice.workspace.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(guest.rpc.workspaces.get({ wid: alice.workspace.id })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('lets members write their own content and moderators any content', async () => {
    const alice = await signUp(server.baseUrl, 'mod-alice');
    const bob = await signUp(server.baseUrl, 'mod-bob');
    const wid = alice.workspace.id;
    await alice.rpc.workspaces.setMember({ wid, email: 'mod-bob@lyvely.test', role: 'member' });

    const fromAlice = await alice.rpc.messages.create({ wid, data: { text: 'from alice' } });
    const fromBob = await bob.rpc.messages.create({ wid, data: { text: 'from bob' } });

    await expect(
      bob.rpc.messages.update({ wid, cid: fromAlice.id, data: { text: 'hijacked' } })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await bob.rpc.messages.update({ wid, cid: fromBob.id, data: { text: 'edited by bob' } });
    await alice.rpc.messages.delete({ wid, cid: fromBob.id });
  });

  it('applies content visibility inside a visible workspace', async () => {
    const alice = await signUp(server.baseUrl, 'vis-alice');
    const carol = await signUp(server.baseUrl, 'vis-carol');
    const group = await alice.rpc.workspaces.create({
      name: 'Open group',
      handle: 'open-group',
      visibility: 'user',
    });

    await alice.rpc.messages.create({ wid: group.id, data: { text: 'members only' } });

    expect(await carol.rpc.workspaces.get({ wid: group.id })).toMatchObject({ role: 'user' });
    expect(await carol.rpc.messages.list({ wid: group.id })).toEqual([]);
    await expect(
      carol.rpc.messages.create({ wid: group.id, data: { text: 'x' } })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('lists what a workspace can configure, for those who may configure it', async () => {
    const alice = await signUp(server.baseUrl, 'settings-alice');
    const bob = await signUp(server.baseUrl, 'settings-bob');
    const wid = alice.workspace.id;
    await alice.rpc.workspaces.setPermission({ wid, permission: 'messages.create', role: 'guest' });

    const { permissions } = await alice.rpc.workspaces.settings({ wid });
    const permission = permissions.find(({ id }) => id === 'messages.create');
    expect(permission).toMatchObject({ moduleId: 'messages', role: 'guest' });
    expect(permission?.roles).toContain('admin');
    expect(permission?.roles).not.toContain('owner');
    await expect(bob.rpc.workspaces.settings({ wid })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('stops admins from changing an owner', async () => {
    const alice = await signUp(server.baseUrl, 'own-alice');
    const bob = await signUp(server.baseUrl, 'own-bob');
    const wid = alice.workspace.id;
    await alice.rpc.workspaces.setMember({ wid, email: 'own-bob@lyvely.test', role: 'admin' });

    await expect(
      bob.rpc.workspaces.setMember({ wid, email: 'own-alice@lyvely.test', role: 'member' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('finds workspaces by handle and lists their members', async () => {
    const alice = await signUp(server.baseUrl, 'handle-alice');
    const bob = await signUp(server.baseUrl, 'handle-bob');
    const group = await alice.rpc.workspaces.create({ name: 'Handles', handle: 'handles-group' });
    await alice.rpc.workspaces.setMember({
      wid: group.id,
      email: 'handle-bob@lyvely.test',
      role: 'member',
    });

    expect(await bob.rpc.workspaces.byHandle({ handle: 'handles-group' })).toMatchObject({
      id: group.id,
      role: 'member',
    });
    await expect(
      alice.rpc.workspaces.byHandle({ handle: bob.workspace.handle })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const members = await bob.rpc.workspaces.members({ wid: group.id });
    expect(members.map((m) => [m.displayName, m.role])).toEqual([
      ['handle-alice', 'owner'],
      ['handle-bob', 'member'],
    ]);
  });

  it('lets a workspace grant a permission to another role, within its limits', async () => {
    const alice = await signUp(server.baseUrl, 'grant-alice');
    const bob = await signUp(server.baseUrl, 'grant-bob');
    const group = await alice.rpc.workspaces.create({
      name: 'Guests welcome',
      handle: 'guests-welcome',
      visibility: 'guest',
    });
    const wid = group.id;
    await alice.rpc.workspaces.setMember({ wid, email: 'grant-bob@lyvely.test', role: 'guest' });

    await expect(
      bob.rpc.messages.create({ wid, data: { text: 'as guest' } })
    ).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    expect((await bob.rpc.workspaces.get({ wid })).permissions).not.toContain('messages.create');

    await alice.rpc.workspaces.setPermission({ wid, permission: 'messages.create', role: 'guest' });
    expect((await bob.rpc.workspaces.get({ wid })).permissions).toContain('messages.create');
    await bob.rpc.messages.create({ wid, data: { text: 'as guest' } });

    // `messages.create` can't go beyond registered users.
    await expect(
      alice.rpc.workspaces.setPermission({ wid, permission: 'messages.create', role: 'visitor' })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      bob.rpc.workspaces.setPermission({ wid, permission: 'messages.create', role: 'member' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});

describe('live updates over WebSocket', () => {
  it("delivers another user's writes to a subscribed member", async () => {
    const alice = await signUp(server.baseUrl, 'live-alice');
    const bob = await signUp(server.baseUrl, 'live-bob');
    const wid = alice.workspace.id;
    await alice.rpc.workspaces.setMember({ wid, email: 'live-bob@lyvely.test', role: 'member' });

    const { ws, rpc } = await bob.connect();
    const sync = await openSync(rpc);
    await sync.subscribe({
      key: 'stream',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      snapshot: false,
    });

    const message = await alice.rpc.messages.create({ wid, data: { text: 'live!' } });
    expect(await sync.nextFor('stream')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: message.id, content: { text: 'live!' } },
    });

    await alice.rpc.messages.update({ wid, cid: message.id, data: { text: 'edited' } });
    expect(await sync.nextFor('stream')).toMatchObject({
      kind: 'sync.upsert',
      model: { content: { text: 'edited' } },
    });

    await alice.rpc.messages.delete({ wid, cid: message.id });
    expect(await sync.nextFor('stream')).toMatchObject({ kind: 'sync.remove', id: message.id });

    ws.close();
  });

  it('also accepts regular procedure calls on the socket', async () => {
    const alice = await signUp(server.baseUrl, 'wscall-alice');
    const { ws, rpc } = await alice.connect();

    const message = await rpc.messages.create({
      wid: alice.workspace.id,
      data: { text: 'over the socket' },
    });
    expect(message.content.text).toBe('over the socket');
    ws.close();
  });

  it('refuses subscriptions to workspaces the user cannot see', async () => {
    const alice = await signUp(server.baseUrl, 'livedeny-alice');
    const mallory = await signUp(server.baseUrl, 'livedeny-mallory');
    const { ws, rpc } = await mallory.connect();

    await expect(subscribeWorkspace(rpc, alice.workspace.id)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    ws.close();
  });

  it('rejects sockets from foreign origins', async () => {
    const foreign = new WebSocket(`${server.baseUrl.replace('http', 'ws')}/ws`, {
      headers: { origin: 'https://evil.test' },
    });
    const [, response] = await once(foreign, 'unexpected-response');
    expect(response.statusCode).toBe(403);

    const allowed = await connectWs(server.baseUrl, { origin: ALLOWED_ORIGIN });
    allowed.ws.close();
  });

  it('ends subscriptions when the socket closes', async () => {
    const alice = await signUp(server.baseUrl, 'liveclose-alice');
    const topicsBefore = server.app.platform.live.topicCount;
    const { ws, rpc } = await alice.connect();
    await subscribeWorkspace(rpc, alice.workspace.id);
    expect(server.app.platform.live.topicCount).toBe(topicsBefore + 1);

    ws.close();
    await once(ws, 'close');
    await expect.poll(() => server.app.platform.live.topicCount).toBe(topicsBefore);
  });
});
