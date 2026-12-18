import { afterAll, beforeAll, expect, it } from 'vitest';
import type { LiveSyncMessage } from '@lyvely/core/shared';
import { openSync, signUp, startTestServer } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(async () => {
  await server?.app.stop();
});

function ids(message: LiveSyncMessage) {
  if (message.kind !== 'sync.snapshot') throw new Error(`Expected a snapshot, got ${message.kind}`);
  return message.models.map((model) => model.id).sort();
}

it('subscribes signed-in sessions to their user and workspaces', async () => {
  const alice = await signUp(server.baseUrl, 'sync-defaults-alice');
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    expect(await sync.nextFor('$user')).toMatchObject({
      kind: 'sync.snapshot',
      models: [{ id: alice.user.id, displayName: 'sync-defaults-alice' }],
    });
    expect(await sync.nextFor('$workspaces')).toMatchObject({
      kind: 'sync.snapshot',
      models: [{ id: alice.workspace.id, role: 'owner' }],
    });

    await server.app.db.execute(
      `UPDATE users SET display_name = 'Alice' WHERE id = '${alice.user.id}'`
    );
    expect(await sync.nextFor('$user')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: alice.user.id, displayName: 'Alice' },
    });

    // A new membership changes which workspaces are the user's.
    const group = await alice.rpc.workspaces.create({ name: 'Sync group', handle: 'sync-group' });
    expect(ids(await sync.nextFor('$workspaces'))).toEqual([alice.workspace.id, group.id].sort());
    await server.app.db.execute(`UPDATE workspaces SET name = 'Renamed' WHERE id = '${group.id}'`);
    expect(await sync.nextFor('$workspaces')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: group.id, name: 'Renamed', role: 'owner' },
    });
  } finally {
    ws.close();
  }
});

it('pushes changes matching a DNF filter: edits, filter exits and deletes', async () => {
  const alice = await signUp(server.baseUrl, 'sync-dnf-alice');
  const wid = alice.workspace.id;
  const first = await alice.rpc.messages.create({ wid, data: { text: 'first' } });
  const second = await alice.rpc.messages.create({ wid, data: { text: 'second' } });
  const other = await alice.rpc.messages.create({ wid, data: { text: 'not selected' } });
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    await sync.subscribe({
      key: 'shown',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [
        { id: [first.id], type: 'message' },
        { id: second.id, visibility: 3 },
      ],
    });
    expect(ids(await sync.nextFor('shown'))).toEqual([first.id, second.id].sort());

    await server.app.db.execute(
      `UPDATE content SET text = 'edited directly' WHERE id = '${first.id}'`
    );
    expect(await sync.nextFor('shown')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: first.id, content: { text: 'edited directly' } },
    });
    await server.app.db.execute(`UPDATE content SET text = 'unrelated' WHERE id = '${other.id}'`);
    // Matching the id is not enough: every field of the clause must match.
    await server.app.db.execute(`UPDATE content SET type = 'other' WHERE id = '${first.id}'`);
    expect(await sync.nextFor('shown')).toEqual({
      kind: 'sync.remove',
      keys: ['shown'],
      entity: 'content',
      id: first.id,
    });
    await server.app.db.execute(`DELETE FROM content WHERE id = '${second.id}'`);
    expect(await sync.nextFor('shown')).toEqual({
      kind: 'sync.remove',
      keys: ['shown'],
      entity: 'content',
      id: second.id,
    });
    expect(
      sync.pending().filter((message) => 'model' in message && message.model.id === other.id)
    ).toEqual([]);
  } finally {
    ws.close();
  }
});

it('removes rows that move workspaces, but only when a filtered column changed otherwise', async () => {
  const alice = await signUp(server.baseUrl, 'sync-move-alice');
  const wid = alice.workspace.id;
  const group = await alice.rpc.workspaces.create({
    name: 'Move target',
    handle: 'sync-move-target',
  });
  const message = await alice.rpc.messages.create({ wid, data: { text: 'moving' } });
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    const next = () => sync.next((m) => 'entity' in m && m.entity === 'content');
    // Not filtered by the text, so it receives the edit.
    await sync.subscribe({
      key: 'texts',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ text: 'moving' }],
    });
    await sync.subscribe({
      key: 'others',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ type: 'other' }],
    });
    expect(ids(await sync.nextFor('texts'))).toEqual([message.id]);
    expect(ids(await sync.nextFor('others'))).toEqual([]);

    // `others` doesn't filter by `title` or `text`, so neither change can have removed the row from it.
    await server.app.db.execute(`UPDATE content SET title = 'retitled' WHERE id = '${message.id}'`);
    expect(await next()).toMatchObject({
      kind: 'sync.upsert',
      keys: ['texts'],
      model: { content: { title: 'retitled' } },
    });
    await server.app.db.execute(`UPDATE content SET text = 'edited' WHERE id = '${message.id}'`);
    expect(await next()).toEqual({
      kind: 'sync.remove',
      keys: ['texts'],
      entity: 'content',
      id: message.id,
    });

    // Leaving the workspace removes it from every subscription that could see it, filtered or not.
    await server.app.db.execute(
      `UPDATE content SET wid = '${group.id}' WHERE id = '${message.id}'`
    );
    const moved = await next();
    expect(moved).toMatchObject({ kind: 'sync.remove', entity: 'content', id: message.id });
    expect((moved as { keys: string[] }).keys.sort()).toEqual(['others', 'texts']);
  } finally {
    ws.close();
  }
});

it('watches new root content without a snapshot', async () => {
  const alice = await signUp(server.baseUrl, 'sync-new-alice');
  const wid = alice.workspace.id;
  const existing = await alice.rpc.messages.create({ wid, data: { text: 'existing' } });
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    await sync.subscribe({
      key: 'new',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ parentId: null }],
      snapshot: false,
    });
    await alice.rpc.messages.create({ wid, data: { text: 'reply' }, parentId: existing.id });
    const root = await alice.rpc.messages.create({ wid, data: { text: 'new root' } });
    // The reply itself doesn't match, but it changes the count of its root parent.
    expect(await sync.nextFor('new')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: existing.id, meta: { childCount: 1 } },
    });
    const message = await sync.nextFor('new');
    expect(message).toMatchObject({
      kind: 'sync.upsert',
      model: { id: root.id, meta: { parentId: null } },
    });
  } finally {
    ws.close();
  }
});

it('enforces visibility and reloads subscriptions when access changes', async () => {
  const alice = await signUp(server.baseUrl, 'sync-access-alice');
  const bob = await signUp(server.baseUrl, 'sync-access-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({
    wid,
    email: 'sync-access-bob@lyvely.test',
    role: 'member',
  });
  const message = await alice.rpc.messages.create({ wid, data: { text: 'member only' } });
  const { ws, rpc } = await bob.connect();
  try {
    const sync = await openSync(rpc);
    await sync.subscribe({
      key: 'content',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ id: message.id }],
    });
    expect(ids(await sync.nextFor('content'))).toEqual([message.id]);

    // Guests may not see the workspace, so the subscription ends.
    await alice.rpc.workspaces.setMember({
      wid,
      email: 'sync-access-bob@lyvely.test',
      role: 'guest',
    });
    expect(await sync.nextFor('content')).toMatchObject({ kind: 'sync.closed', code: 'NOT_FOUND' });
    await alice.rpc.workspaces.setMember({
      wid,
      email: 'sync-access-bob@lyvely.test',
      role: 'member',
    });
    await sync.next(
      (m) =>
        m.kind === 'sync.snapshot' &&
        m.key === '$workspaces' &&
        m.models.some((model) => model.id === wid && 'role' in model && model.role === 'member')
    );
    await sync.subscribe({
      key: 'content',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ id: message.id }],
    });
    expect(ids(await sync.nextFor('content'))).toEqual([message.id]);

    await server.app.db.execute(`UPDATE content SET visibility = 0 WHERE id = '${message.id}'`);
    expect(await sync.nextFor('content')).toMatchObject({ kind: 'sync.remove', id: message.id });
    // Bob couldn't see it before, so changes that keep it hidden from him send nothing.
    await server.app.db.execute(
      `UPDATE content SET visibility = 1, text = 'still hidden' WHERE id = '${message.id}'`
    );
    await server.app.db.execute(`UPDATE content SET visibility = 3 WHERE id = '${message.id}'`);
    expect(await sync.nextFor('content')).toMatchObject({
      kind: 'sync.upsert',
      model: { id: message.id, content: { text: 'still hidden' } },
    });

    await expect(
      sync.subscribe({
        key: 'bad',
        entity: 'workspaces',
        scope: 'workspace',
        params: { wid },
        filter: [{ passwordHash: 'invalid' }],
      } as never)
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      sync.subscribe({
        key: 'bad',
        entity: 'users',
        scope: 'me',
        filter: [{ passwordHash: 'x' }],
      } as never)
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await expect(
      sync.subscribe({
        key: 'bad',
        entity: 'content',
        scope: 'workspace',
        params: { wid },
        filter: [{ config: 'x' }],
      } as never)
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });
  } finally {
    ws.close();
  }

  const outsider = await signUp(server.baseUrl, 'sync-access-outsider');
  const connection = await outsider.connect();
  try {
    const sync = await openSync(connection.rpc);
    await expect(
      sync.subscribe({ key: 'content', entity: 'content', scope: 'workspace', params: { wid } })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  } finally {
    connection.ws.close();
  }
});

it('treats empty DNF and empty IN lists as matching nothing', async () => {
  const alice = await signUp(server.baseUrl, 'sync-empty-alice');
  const wid = alice.workspace.id;
  await alice.rpc.messages.create({ wid, data: { text: 'not matched' } });
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    const cases: [string, Record<string, string[]>[]][] = [
      ['none', []],
      ['empty-in', [{ id: [] }]],
    ];
    for (const [key, filter] of cases) {
      await sync.subscribe({ key, entity: 'content', scope: 'workspace', params: { wid }, filter });
      expect(ids(await sync.nextFor(key))).toEqual([]);
    }
  } finally {
    ws.close();
  }
});

it('reloads snapshots after a notification gap and asks for reloads of the others', async () => {
  const alice = await signUp(server.baseUrl, 'sync-resync-alice');
  const wid = alice.workspace.id;
  const { ws, rpc } = await alice.connect();
  try {
    const sync = await openSync(rpc);
    await sync.subscribe({
      key: 'snapshot',
      entity: 'workspaces',
      scope: 'workspace',
      params: { wid },
    });
    expect(ids(await sync.nextFor('snapshot'))).toEqual([wid]);
    await sync.subscribe({
      key: 'changes',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      snapshot: false,
    });

    await server.app.platform.liveSync.resync();
    expect(await sync.nextFor('changes')).toEqual({ kind: 'sync.resync', keys: ['changes'] });
    expect(ids(await sync.nextFor('snapshot'))).toEqual([wid]);
  } finally {
    ws.close();
  }
});

it('stops updates on unsubscribe, closes sessions with their stream and keeps sessions private', async () => {
  const alice = await signUp(server.baseUrl, 'sync-close-alice');
  const mallory = await signUp(server.baseUrl, 'sync-close-mallory');
  const wid = alice.workspace.id;
  const before = server.app.platform.liveSync.sessionCount;
  const { ws, rpc } = await alice.connect();
  const other = await mallory.connect();
  try {
    const sync = await openSync(rpc);
    expect(server.app.platform.liveSync.sessionCount).toBe(before + 1);
    await expect(
      other.rpc.live.subscribe({
        sessionId: sync.sessionId,
        key: 'stolen',
        entity: 'content',
        scope: 'workspace',
        params: { wid },
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await sync.subscribe({
      key: 'changes',
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      snapshot: false,
    });
    await sync.unsubscribe('changes');
    await alice.rpc.messages.create({ wid, data: { text: 'unwatched' } });
    await alice.rpc.messages.create({ wid, data: { text: 'barrier' } });
    await server.app.platform.liveSync.run(async () => undefined);
    expect(
      sync
        .pending()
        .filter((message) => message.kind === 'sync.upsert' && message.entity === 'content')
    ).toEqual([]);

    await sync.stop();
    await expect.poll(() => server.app.platform.liveSync.sessionCount).toBe(before);
  } finally {
    ws.close();
    other.ws.close();
  }
});
