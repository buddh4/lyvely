import { effectScope, nextTick, ref } from 'vue';
import { beforeEach, expect, it, vi } from 'vitest';
import type { EntitySnapshot, EntitySubscription, ContentModel } from '@lyvely-next/core/shared';
import { createEntitySubscriptions } from './entity-subscriptions';
import { useLiveEntities } from './composables/use-live-entities';

const injected = vi.hoisted(() => ({ store: undefined as unknown as ReturnType<typeof createEntitySubscriptions> }));
vi.mock('./stores/live-entities.store', () => ({ useLiveEntitiesStore: () => injected.store }));

class Stream implements AsyncIterableIterator<EntitySnapshot> {
  queue: IteratorResult<EntitySnapshot>[] = [];
  waiting?: (value: IteratorResult<EntitySnapshot>) => void;
  next(): Promise<IteratorResult<EntitySnapshot>> {
    const item = this.queue.shift();
    return item ? Promise.resolve(item) : new Promise((resolve) => { this.waiting = resolve; });
  }
  send(value: EntitySnapshot) { this.push({ done: false, value }); }
  push(value: IteratorResult<EntitySnapshot>) {
    if (this.waiting) { const resolve = this.waiting; this.waiting = undefined; resolve(value); }
    else {
      this.queue.push(value);
    }
  }
  async return(): Promise<IteratorResult<EntitySnapshot>> {
    const result = { done: true as const, value: undefined };
    this.push(result);
    return result;
  }
  [Symbol.asyncIterator]() { return this; }
}
const wid = '00000000-0000-4000-8000-000000000001';
const input: EntitySubscription<'content'> = { table: 'content', wid, filter: [{ id: ['one', 'two'] }] };
function model(id: string, text = id): ContentModel {
  return { id, wid, oid: null, type: 'message', content: { title: null, text }, tagIds: [], config: {}, state: {},
    meta: { createdBy: 'user', createdAs: { type: 'user', authorId: 'user' }, createdAt: new Date(), updatedAt: new Date(),
      parentId: null, streamSort: 0, visibility: 3, archived: false } };
}
function snapshot(entities: ContentModel[], revision = 1): EntitySnapshot {
  return { kind: 'entities.snapshot', table: 'content', wid, source: 'server', revision, entities };
}
let calls: Array<{ input: EntitySubscription; signal: AbortSignal; stream: Stream }>;
let store: ReturnType<typeof createEntitySubscriptions>;
beforeEach(() => {
  calls = [];
  store = createEntitySubscriptions(async (input, signal) => {
    const stream = new Stream();
    signal.addEventListener('abort', () => { void stream.return(); }, { once: true });
    calls.push({ input, signal, stream });
    return stream;
  }, 1);
  injected.store = store;
});

it('shares equivalent DNF streams until their last consumer unsubscribes', async () => {
  const a = store.subscribe(input);
  const b = store.subscribe({ ...input, filter: [{ id: ['two', 'one', 'one'] }] });
  expect(calls).toHaveLength(1);
  calls[0]!.stream.send(snapshot([model('one')]));
  await vi.waitFor(() => expect(a.ready.value).toBe(true));
  expect(a.entities.value[0]).toBe(b.entities.value[0]);
  a.unsubscribe();
  a.unsubscribe();
  expect(a.entities.value).toEqual([]);
  expect(a.ready.value).toBe(false);
  expect(calls[0]!.signal.aborted).toBe(false);
  expect(b.entities.value).toHaveLength(1);
  b.unsubscribe();
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(b.entities.value).toEqual([]);
});

it('preserves entity identity across overlapping filters, updates and membership removal', async () => {
  const a = store.subscribe(input);
  const b = store.subscribe({ table: 'content', wid, filter: [{ type: 'message' }] });
  calls[0]!.stream.send(snapshot([model('one')]));
  calls[1]!.stream.send(snapshot([model('one')]));
  await vi.waitFor(() => expect(b.entities.value).toHaveLength(1));
  const entity = a.entities.value[0];
  expect(entity).toBe(b.entities.value[0]);
  calls[1]!.stream.send(snapshot([model('one', 'updated')], 3));
  await vi.waitFor(() => expect(entity?.content.text).toBe('updated'));
  // An older snapshot from the overlapping query must not roll the shared model backwards.
  calls[0]!.stream.send(snapshot([model('one', 'stale')], 2));
  await nextTick();
  expect(entity?.content.text).toBe('updated');
  calls[0]!.stream.send(snapshot([], 4));
  await vi.waitFor(() => expect(a.entities.value).toEqual([]));
  expect(b.entities.value[0]).toBe(entity);
  a.unsubscribe();
  expect(calls[1]!.signal.aborted).toBe(false);
  store.dispose();
});

it('ignores late data after unsubscribe and clears data before changing authentication', async () => {
  const a = store.subscribe(input);
  calls[0]!.stream.send(snapshot([model('one')]));
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));
  store.reset();
  expect(a.entities.value).toEqual([]);
  expect(a.ready.value).toBe(false);
  expect(calls[0]!.signal.aborted).toBe(true);
  expect(calls).toHaveLength(2);
  calls[0]!.stream.send(snapshot([model('one', 'old session')], 99));
  calls[1]!.stream.send(snapshot([model('one', 'new session')], 1));
  await vi.waitFor(() => expect(a.entities.value[0]?.content.text).toBe('new session'));
  a.unsubscribe();
});

it('reconnects and replaces snapshots without replacing surviving entity objects', async () => {
  const a = store.subscribe(input);
  calls[0]!.stream.send(snapshot([model('one'), model('two')]));
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(2));
  const entity = a.entities.value[0];
  await calls[0]!.stream.return();
  await vi.waitFor(() => expect(calls).toHaveLength(2));
  calls[1]!.stream.send({ ...snapshot([model('one', 'after reconnect')], 0), source: 'new server' });
  await vi.waitFor(() => expect(a.entities.value).toHaveLength(1));
  expect(a.entities.value[0]).toBe(entity);
  expect(entity?.content.text).toBe('after reconnect');
  a.unsubscribe();
});

it('switches reactive filters and releases composable consumers on scope disposal', async () => {
  const firstScope = effectScope();
  const secondScope = effectScope();
  const ids = ref(['one']);
  const a = firstScope.run(() => useLiveEntities(() => ({ table: 'content', wid, filter: [{ id: ids.value }] })))!;
  secondScope.run(() => useLiveEntities({ table: 'content', wid, filter: [{ id: ['one'] }] }));
  expect(calls).toHaveLength(1);
  ids.value = ['two'];
  await nextTick();
  expect(calls).toHaveLength(2);
  expect(calls[0]!.signal.aborted).toBe(false);
  calls[1]!.stream.send(snapshot([model('two')]));
  await vi.waitFor(() => expect(a.entities.value[0]?.id).toBe('two'));
  firstScope.stop();
  expect(calls[1]!.signal.aborted).toBe(true);
  expect(calls[0]!.signal.aborted).toBe(false);
  secondScope.stop();
  expect(calls[0]!.signal.aborted).toBe(true);
});
