import { afterAll, beforeAll, expect, it } from 'vitest';
import type { EntitySnapshot } from '@lyvely-next/core/shared';
import { signUp, startTestServer, withTimeout } from './helpers';

let server: Awaited<ReturnType<typeof startTestServer>>;
beforeAll(async () => { server = await startTestServer(); });
afterAll(async () => { await server?.app.stop(); });
async function next(iterator: AsyncIterator<EntitySnapshot>) {
  const result = await withTimeout(iterator.next(), 2000);
  if (result.done) throw new Error('Entity subscription ended');
  return result.value;
}

it('loads DNF-filtered content and tracks raw SQL updates, filter exits and deletes', async () => {
  const alice = await signUp(server.baseUrl, 'entity-alice');
  const wid = alice.workspace.id;
  const first = await alice.rpc.messages.create({ wid, data: { text: 'first' } });
  const second = await alice.rpc.messages.create({ wid, data: { text: 'second' } });
  const other = await alice.rpc.messages.create({ wid, data: { text: 'not selected' } });
  const { ws, rpc } = await alice.connect();
  try {
    const events = await rpc.live.entities({ table: 'content', wid,
      filter: [{ id: [first.id], type: 'message' }, { id: second.id, visibility: 3 }] });
    const initial = await next(events);
    expect(initial.entities.map((model) => model.id).sort()).toEqual([first.id, second.id].sort());
    expect(initial.entities.map((model) => model.id)).not.toContain(other.id);

    await server.app.db.execute(`UPDATE content SET text = 'edited directly' WHERE id = '${first.id}'`);
    expect((await next(events)).entities).toContainEqual(expect.objectContaining({ id: first.id, content: { title: null, text: 'edited directly' } }));
    // Matching the ID is insufficient: all predicates in this clause must hold.
    await server.app.db.execute(`UPDATE content SET type = 'other' WHERE id = '${first.id}'`);
    expect((await next(events)).entities.map((model) => model.id)).toEqual([second.id]);
    await server.app.db.execute(`DELETE FROM content WHERE id = '${second.id}'`);
    expect((await next(events)).entities).toEqual([]);
    await events.return(undefined);
  } finally { ws.close(); }
});

it('never bypasses workspace or content visibility and refreshes after role changes', async () => {
  const alice = await signUp(server.baseUrl, 'entity-access-alice');
  const bob = await signUp(server.baseUrl, 'entity-access-bob');
  const wid = alice.workspace.id;
  await alice.rpc.workspaces.setMember({ wid, email: 'entity-access-bob@lyvely.test', role: 'member' });
  const message = await alice.rpc.messages.create({ wid, data: { text: 'member only' } });
  const { ws, rpc } = await bob.connect();
  try {
    const events = await rpc.live.entities({ table: 'content', wid, filter: [{ id: message.id }] });
    expect((await next(events)).entities).toHaveLength(1);
    await alice.rpc.workspaces.setMember({ wid, email: 'entity-access-bob@lyvely.test', role: 'guest' });
    expect((await next(events)).entities).toEqual([]);
    await alice.rpc.workspaces.setMember({ wid, email: 'entity-access-bob@lyvely.test', role: 'member' });
    expect((await next(events)).entities).toHaveLength(1);
    await server.app.db.execute(`UPDATE content SET visibility = 0 WHERE id = '${message.id}'`);
    expect((await next(events)).entities).toEqual([]);
    await expect(rpc.live.entities({ table: 'workspaces', wid, filter: [{ passwordHash: 'invalid' }] } as never)
      .then((iterator) => iterator.next())).rejects.toMatchObject({ code: 'BAD_REQUEST' });
    await events.return(undefined);
  } finally { ws.close(); }
  const outsider = await signUp(server.baseUrl, 'entity-access-outsider');
  const connection = await outsider.connect();
  try {
    await expect(connection.rpc.live.entities({ table: 'content', wid, filter: [{}] })
      .then((iterator) => iterator.next())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  } finally { connection.ws.close(); }
});

it('tracks workspaces and resynchronizes active snapshots after a listener gap', async () => {
  const alice = await signUp(server.baseUrl, 'entity-workspace-alice');
  const wid = alice.workspace.id;
  const { ws, rpc } = await alice.connect();
  const before = server.app.platform.live.topicCount;
  try {
    const events = await rpc.live.entities({ table: 'workspaces', wid, filter: [{ id: wid }] });
    expect((await next(events)).entities[0]).toMatchObject({ id: wid, role: 'owner' });
    expect(server.app.platform.live.topicCount).toBe(before + 1);
    await server.app.db.execute(`UPDATE workspaces SET name = 'New workspace name' WHERE id = '${wid}'`);
    expect((await next(events)).entities[0]).toMatchObject({ id: wid, name: 'New workspace name' });
    server.app.platform.live.resyncWorkspaces();
    expect((await next(events)).entities[0]).toMatchObject({ name: 'New workspace name' });
    await events.return(undefined);
    await expect.poll(() => server.app.platform.live.topicCount).toBe(before);
  } finally { ws.close(); }
});

it('treats empty DNF and empty IN lists as matching nothing', async () => {
  const alice = await signUp(server.baseUrl, 'entity-empty-alice');
  const wid = alice.workspace.id;
  await alice.rpc.messages.create({ wid, data: { text: 'not matched' } });
  const { ws, rpc } = await alice.connect();
  try {
    for (const filter of [[], [{ id: [] }]]) {
      const events = await rpc.live.entities({ table: 'content', wid, filter });
      expect((await next(events)).entities).toEqual([]);
      await events.return(undefined);
    }
  } finally { ws.close(); }
});
