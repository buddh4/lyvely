import { computed, reactive, readonly, shallowReactive, shallowRef, type ComputedRef, type DeepReadonly, type ShallowRef } from 'vue';
import { entitySubscriptionKey, type EntitySnapshot, type EntitySubscription,
  type LiveEntityModels, type LiveEntityTable } from '@lyvely-next/core/shared';

type Entity = LiveEntityModels[LiveEntityTable];
export type EntityStream = (input: EntitySubscription, signal: AbortSignal) => Promise<AsyncIterable<EntitySnapshot>>;
export interface LiveEntitiesSubscription<T extends LiveEntityTable> {
  entities: ComputedRef<readonly DeepReadonly<LiveEntityModels[T]>[]>;
  ready: ComputedRef<boolean>;
  error: ComputedRef<unknown>;
  unsubscribe(): void;
}
interface Entry {
  input: EntitySubscription;
  consumers: number;
  ids: ShallowRef<string[]>;
  ready: ShallowRef<boolean>;
  error: ShallowRef<unknown>;
  controller: AbortController;
}
interface EntityRecord { value: Entity; queries: Set<string>; revision: number }

/** Per-app identity map and reference-counted query streams, independent of sockets and component lifecycle. */
export function createEntitySubscriptions(open: EntityStream, retryMs = 2000) {
  const records = shallowReactive(new Map<string, EntityRecord>());
  const entries = new Map<string, Entry>();
  const retiredSources = new Set<string>();
  let source: string | undefined;
  let disposed = false;
  const recordKey = (table: LiveEntityTable, id: string) => `${table}:${id}`;

  function releaseIds(key: string, entry: Entry, ids: readonly string[]) {
    for (const id of ids) {
      const rk = recordKey(entry.input.table, id);
      const record = records.get(rk);
      record?.queries.delete(key);
      if (record && !record.queries.size) {
        records.delete(rk);
      }
    }
  }

  function apply(key: string, entry: Entry, snapshot: EntitySnapshot) {
    if (snapshot.table !== entry.input.table || snapshot.wid !== entry.input.wid) throw new Error('Entity snapshot scope mismatch');
    if (retiredSources.has(snapshot.source)) return;
    if (source && source !== snapshot.source) {
      retiredSources.add(source);
      for (const record of records.values()) {
        record.revision = -1;
      }
    }
    source = snapshot.source;
    const ids: string[] = [];
    for (const model of snapshot.entities) {
      const rk = recordKey(snapshot.table, model.id);
      let record = records.get(rk);
      if (!record) {
        record = { value: reactive({ ...model }) as Entity, queries: new Set(), revision: -1 };
        records.set(rk, record);
      }
      if (snapshot.revision >= record.revision) {
        // Keep the proxy identity while replacing its data, including fields removed by the server.
        for (const field of Object.keys(record.value)) {
          if (!(field in model)) {
            Reflect.deleteProperty(record.value, field);
          }
        }
        Object.assign(record.value, model);
        record.revision = snapshot.revision;
      }
      record.queries.add(key);
      ids.push(model.id);
    }
    const next = new Set(ids);
    releaseIds(key, entry, entry.ids.value.filter((id) => !next.has(id)));
    entry.ids.value = [...next];
    entry.ready.value = true;
    entry.error.value = undefined;
  }

  async function follow(key: string, entry: Entry) {
    const signal = entry.controller.signal;
    while (!signal.aborted) {
      try {
        const stream = await open(entry.input, signal);
        for await (const snapshot of stream) {
          if (signal.aborted) return; // An old query/identity must never write after unsubscribe/reset.
          apply(key, entry, snapshot);
        }
        if (!signal.aborted) throw new Error('Entity subscription disconnected');
      } catch (error) {
        if (signal.aborted) return;
        entry.error.value = error;
        entry.ready.value = false;
        const code = (error as { code?: string } | null)?.code;
        if (code && ['BAD_REQUEST', 'UNAUTHORIZED', 'FORBIDDEN', 'NOT_FOUND'].includes(code)) {
          releaseIds(key, entry, entry.ids.value);
          entry.ids.value = [];
          return;
        }
      }
      await retryDelay(retryMs, signal);
    }
  }

  function subscribe<T extends LiveEntityTable>(input: EntitySubscription<T>): LiveEntitiesSubscription<T> {
    if (disposed) throw new Error('Entity subscriptions have been disposed');
    // Detach from caller-owned reactive arrays; changing a filter is handled by the composable's watcher.
    const copy = JSON.parse(JSON.stringify(input)) as EntitySubscription;
    const key = entitySubscriptionKey(copy);
    let entry = entries.get(key);
    if (!entry) {
      entry = { input: copy, consumers: 0, ids: shallowRef<string[]>([]), ready: shallowRef(false),
        error: shallowRef<unknown>(), controller: new AbortController() };
      entries.set(key, entry);
      void follow(key, entry);
    }
    entry.consumers++;
    const shared = entry;
    const unsubscribed = shallowRef(false);
    return {
      entities: computed(() => unsubscribed.value ? [] : shared.ids.value.flatMap((id) => {
        const record = records.get(recordKey(input.table, id));
        return record ? [readonly(record.value)] : [];
      })) as unknown as LiveEntitiesSubscription<T>['entities'],
      ready: computed(() => !unsubscribed.value && shared.ready.value),
      error: computed(() => unsubscribed.value ? undefined : shared.error.value),
      unsubscribe() {
        if (unsubscribed.value) return;
        unsubscribed.value = true;
        if (--shared.consumers) return;
        shared.controller.abort();
        releaseIds(key, shared, shared.ids.value);
        shared.ids.value = [];
        shared.ready.value = false;
        entries.delete(key);
      },
    };
  }

  /** Called on authentication changes: drop old data immediately, then resubscribe with the new session. */
  function reset() {
    source = undefined;
    retiredSources.clear();
    for (const [key, entry] of entries) {
      entry.controller.abort();
      releaseIds(key, entry, entry.ids.value);
      entry.ids.value = [];
      entry.ready.value = false;
      entry.error.value = undefined;
      entry.controller = new AbortController();
      void follow(key, entry);
    }
  }

  function dispose() {
    disposed = true;
    for (const entry of entries.values()) {
      entry.controller.abort();
      entry.ids.value = [];
      entry.ready.value = false;
    }
    entries.clear();
    records.clear();
  }

  return { subscribe, reset, dispose };
}

function retryDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    function done() {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    }
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done, { once: true });
    if (signal.aborted) {
      done();
    }
  });
}
