import { effectScope, nextTick, ref } from 'vue';
import { beforeEach, expect, it, vi } from 'vitest';
import type {
  ContentModel,
  LiveSubscribeInput,
  LiveSubscription,
  LiveSyncMessage,
} from '@lyvely/core/shared';
import { createLiveSync } from './live-sync';
import { useLiveEntities } from './composables/use-live-entities';

const injected = vi.hoisted(() => ({
  store: undefined as unknown as ReturnType<typeof createLiveSync>,
}));
vi.mock('./stores/live-sync.store', () => ({ useLiveSyncStore: () => injected.store }));

class Stream implements AsyncIterableIterator<LiveSyncMessage> {
  queue: IteratorResult<LiveSyncMessage>[] = [];
  waiting?: (value: IteratorResult<LiveSyncMessage>) => void;
  next(): Promise<IteratorResult<LiveSyncMessage>> {
    const queued = this.queue.shift();
    return queued
      ? Promise.resolve(queued)
      : new Promise((resolve) => {
          this.waiting = resolve;
        });
  }
  send(value: LiveSyncMessage) {
    this.push({ done: false, value });
  }
  push(value: IteratorResult<LiveSyncMessage>) {
    const waiting = this.waiting;
    this.waiting = undefined;
    if (waiting) {
      waiting(value);
    } else {
      this.queue.push(value);
    }
  }
  async return(): Promise<IteratorResult<LiveSyncMessage>> {
    this.push({ done: true, value: undefined });
    return { done: true, value: undefined };
  }
  [Symbol.asyncIterator]() {
    return this;
  }
}

const wid = '00000000-0000-4000-8000-000000000001';
const input: LiveSubscription<'content'> = {
  entity: 'content',
  scope: 'workspace',
  params: { wid },
  filter: [{ id: ['one', 'two'] }],
};
function model(id: string, text = id): ContentModel {
  return {
    id,
    wid,
    oid: null,
    type: 'message',
    content: { title: null, text },
    tagIds: [],
    config: {},
    state: {},
    meta: {
      createdBy: 'user',
      createdAs: { type: 'user', authorId: 'user' },
      createdAt: new Date(),
      updatedAt: new Date(),
      parentId: null,
      streamSort: 0,
      visibility: 3,
      archived: false,
      childCount: 0,
      sortOrder: null,
      managerIds: [],
      assigneeIds: [],
      permissions: {},
      permissionGroups: {},
    },
  };
}

let streams: Array<{ stream: Stream; signal: AbortSignal }>;
let subscribed: LiveSubscribeInput[];
let unsubscribed: Array<{ sessionId: string; key: string }>;
let store: ReturnType<typeof createLiveSync>;

/** Opens the current session of the latest stream. */
async function ready(session = `session-${streams.length}`) {
  await vi.waitFor(() => expect(streams.length).toBeGreaterThan(0));
  streams.at(-1)!.stream.send({ kind: 'sync.ready', sessionId: session });
  return session;
}
function send(message: LiveSyncMessage) {
  streams.at(-1)!.stream.send(message);
}
function keyOf(index = 0) {
  return subscribed[index]!.key;
}

beforeEach(() => {
  streams = [];
  subscribed = [];
  unsubscribed = [];
  store = createLiveSync(
    {
      open: async (signal) => {
        const stream = new Stream();
        signal.addEventListener(
          'abort',
          () => {
            void stream.return();
          },
          { once: true }
        );
        streams.push({ stream, signal });
        return stream;
      },
      subscribe: async (request) => {
        subscribed.push(request);
      },
      unsubscribe: async (request) => {
        unsubscribed.push(request);
      },
    },
    1
  );
  injected.store = store;
});

it('shares equal subscriptions until their last consumer unsubscribes', async () => {
  const a = store.subscribe(input);
  const b = store.subscribe({ ...input, filter: [{ id: ['two', 'one', 'one'] }] });
  const session = await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(1));
  expect(subscribed[0]).toMatchObject({
    sessionId: session,
    entity: 'content',
    scope: 'workspace',
    params: { wid },
  });
  send({ kind: 'sync.snapshot', key: keyOf(), entity: 'content', models: [model('one')] });
  await vi.waitFor(() => expect(a.ready.value).toBe(true));
  expect(a.entities.value[0]).toBe(b.entities.value[0]);
  a.unsubscribe();
  a.unsubscribe();
  expect(a.entities.value).toEqual([]);
  expect(b.entities.value).toHaveLength(1);
  b.unsubscribe();
  await vi.waitFor(() => expect(unsubscribed).toEqual([{ sessionId: session, key: keyOf() }]));
  expect(b.entities.value).toEqual([]);
});

it('keeps one object per entity across subscriptions, upserts and removals', async () => {
  const a = store.subscribe(input);
  const b = store.subscribe({
    entity: 'content',
    scope: 'workspace',
    params: { wid },
    filter: [{ type: 'message' }],
  });
  await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(2));
  send({ kind: 'sync.snapshot', key: keyOf(0), entity: 'content', models: [model('one')] });
  send({ kind: 'sync.snapshot', key: keyOf(1), entity: 'content', models: [model('one')] });
  await vi.waitFor(() => expect(b.entities.value).toHaveLength(1));
  const entity = a.entities.value[0];
  expect(entity).toBe(b.entities.value[0]);

  send({
    kind: 'sync.upsert',
    keys: [keyOf(0), keyOf(1)],
    entity: 'content',
    model: model('one', 'updated'),
  });
  await vi.waitFor(() => expect(entity?.content.text).toBe('updated'));
  send({ kind: 'sync.upsert', keys: [keyOf(1)], entity: 'content', model: model('three') });
  await vi.waitFor(() => expect(b.entities.value.map((e) => e.id)).toEqual(['one', 'three']));
  expect(a.entities.value.map((e) => e.id)).toEqual(['one']);

  send({ kind: 'sync.remove', keys: [keyOf(0)], entity: 'content', id: 'one' });
  await vi.waitFor(() => expect(a.entities.value).toEqual([]));
  expect(b.entities.value[0]).toBe(entity);
  store.dispose();
});

it('ignores removes of rows a subscription does not hold', async () => {
  const changes: unknown[] = [];
  const a = store.subscribe(input, (change) => changes.push(change));
  await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(1));
  send({ kind: 'sync.snapshot', key: keyOf(), entity: 'content', models: [model('one')] });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));
  send({ kind: 'sync.remove', keys: [keyOf()], entity: 'content', id: 'other' });
  send({ kind: 'sync.remove', keys: [keyOf()], entity: 'content', id: 'one' });
  await vi.waitFor(() => expect(a.entities.value).toEqual([]));
  expect(changes).toEqual([{ type: 'remove', id: 'one' }]);
  store.dispose();
});

it('drops data on reset and ignores messages of the old session', async () => {
  const a = store.subscribe(input);
  await ready('old');
  await vi.waitFor(() => expect(subscribed).toHaveLength(1));
  send({ kind: 'sync.snapshot', key: keyOf(), entity: 'content', models: [model('one')] });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));

  const old = streams[0]!;
  store.reset();
  expect(a.entities.value).toEqual([]);
  expect(a.ready.value).toBe(false);
  expect(old.signal.aborted).toBe(true);
  old.stream.send({
    kind: 'sync.snapshot',
    key: keyOf(),
    entity: 'content',
    models: [model('one', 'old session')],
  });
  await vi.waitFor(() => expect(streams).toHaveLength(2));
  await ready('new');
  await vi.waitFor(() => expect(subscribed.map((s) => s.sessionId)).toEqual(['old', 'new']));
  send({
    kind: 'sync.snapshot',
    key: keyOf(),
    entity: 'content',
    models: [model('one', 'new session')],
  });
  await vi.waitFor(() => expect(a.entities.value[0]?.content.text).toBe('new session'));
  a.unsubscribe();
});

it('resubscribes after reconnecting, keeps surviving objects and signals missed changes', async () => {
  const a = store.subscribe(input);
  const changes = store.subscribe({
    entity: 'content',
    scope: 'workspace',
    params: { wid },
    snapshot: false,
  });
  await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(2));
  await vi.waitFor(() => expect(changes.ready.value).toBe(true));
  send({
    kind: 'sync.snapshot',
    key: keyOf(),
    entity: 'content',
    models: [model('one'), model('two')],
  });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(2));
  const entity = a.entities.value[0];

  await streams[0]!.stream.return();
  await vi.waitFor(() => expect(streams).toHaveLength(2));
  await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(4));
  await vi.waitFor(() => expect(changes.resyncs.value).toBe(1));
  send({
    kind: 'sync.snapshot',
    key: keyOf(),
    entity: 'content',
    models: [model('one', 'after reconnect')],
  });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));
  expect(a.entities.value[0]).toBe(entity);
  expect(entity?.content.text).toBe('after reconnect');

  send({ kind: 'sync.resync', keys: [keyOf(1)] });
  await vi.waitFor(() => expect(changes.resyncs.value).toBe(2));
});

it('reports closed and rejected subscriptions', async () => {
  const a = store.subscribe(input);
  await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(1));
  send({ kind: 'sync.snapshot', key: keyOf(), entity: 'content', models: [model('one')] });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));
  send({ kind: 'sync.closed', key: keyOf(), code: 'NOT_FOUND' });
  await vi.waitFor(() => expect(a.error.value).toMatchObject({ code: 'NOT_FOUND' }));
  expect(a.entities.value).toEqual([]);
});

it('exposes the default user and workspaces subscriptions', async () => {
  store.start();
  await ready();
  send({
    kind: 'sync.snapshot',
    key: '$user',
    entity: 'users',
    models: [{ id: 'u1', email: 'a@b.c', displayName: 'A' }],
  });
  await vi.waitFor(() => expect(store.user.entities.value[0]?.displayName).toBe('A'));
  send({
    kind: 'sync.upsert',
    keys: ['$user'],
    entity: 'users',
    model: { id: 'u1', email: 'a@b.c', displayName: 'B' },
  });
  await vi.waitFor(() => expect(store.user.entities.value[0]?.displayName).toBe('B'));
  expect(subscribed).toEqual([]);
});

it('switches reactive filters and releases composable consumers on scope disposal', async () => {
  const firstScope = effectScope();
  const secondScope = effectScope();
  const ids = ref(['one']);
  const a = firstScope.run(() =>
    useLiveEntities(() => ({
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ id: ids.value }],
    }))
  )!;
  secondScope.run(() =>
    useLiveEntities({
      entity: 'content',
      scope: 'workspace',
      params: { wid },
      filter: [{ id: ['one'] }],
    })
  );
  const session = await ready();
  await vi.waitFor(() => expect(subscribed).toHaveLength(1));
  ids.value = ['two'];
  await nextTick();
  await vi.waitFor(() => expect(subscribed).toHaveLength(2));
  expect(unsubscribed).toEqual([]);
  send({ kind: 'sync.snapshot', key: keyOf(1), entity: 'content', models: [model('two')] });
  await vi.waitFor(() => expect(a.entities.value[0]?.id).toBe('two'));
  firstScope.stop();
  await vi.waitFor(() => expect(unsubscribed).toEqual([{ sessionId: session, key: keyOf(1) }]));
  secondScope.stop();
  await vi.waitFor(() => expect(unsubscribed).toHaveLength(2));
});

it('delivers changes of snapshot-less subscriptions to listeners without keeping entities', async () => {
  const changes: unknown[] = [];
  const incoming = store.subscribe(
    { entity: 'content', scope: 'workspace', params: { wid }, snapshot: false },
    (change) =>
      changes.push(change.type === 'upsert' ? { type: 'upsert', id: change.model.id } : change)
  );
  await ready();
  await vi.waitFor(() => expect(incoming.ready.value).toBe(true));
  send({ kind: 'sync.upsert', keys: [keyOf()], entity: 'content', model: model('one') });
  send({ kind: 'sync.remove', keys: [keyOf()], entity: 'content', id: 'one' });
  send({ kind: 'sync.resync', keys: [keyOf()] });
  await vi.waitFor(() =>
    expect(changes).toEqual([
      { type: 'upsert', id: 'one' },
      { type: 'remove', id: 'one' },
      { type: 'resync' },
    ])
  );
  expect(incoming.entities.value).toEqual([]);

  incoming.unsubscribe();
  send({ kind: 'sync.upsert', keys: [keyOf()], entity: 'content', model: model('two') });
  await nextTick();
  expect(changes).toHaveLength(3);
});
