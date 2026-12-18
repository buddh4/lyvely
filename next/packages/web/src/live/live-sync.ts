import {
  computed,
  reactive,
  readonly,
  shallowReactive,
  shallowRef,
  type ComputedRef,
  type DeepReadonly,
  type ShallowRef,
} from 'vue';
import {
  DEFAULT_LIVE_KEYS,
  liveSubscriptionKey,
  type LiveEntityName,
  type LiveModel,
  type LiveSubscribeInput,
  type LiveSubscription,
  type LiveSyncMessage,
} from '@lyvely/core/shared';

/** The `live.sync`, `live.subscribe` and `live.unsubscribe` procedures, on one connection. */
export interface LiveSyncTransport {
  /** Opens a sync stream. Its first message is `sync.ready`. */
  open(signal: AbortSignal): Promise<AsyncIterable<LiveSyncMessage>>;
  subscribe(input: LiveSubscribeInput): Promise<void>;
  unsubscribe(input: { sessionId: string; key: string }): Promise<void>;
}

/** A change delivered to a subscription. */
export type LiveEntityChange<E extends LiveEntityName = LiveEntityName> =
  | { type: 'upsert'; model: DeepReadonly<LiveModel<E>> }
  /** Without a snapshot, it may arrive for rows the listener never received. */
  | { type: 'remove'; id: string }
  /** Changes may have been missed, e.g. during a reconnect: reload what you show. */
  | { type: 'resync' };

export type LiveChangeListener<E extends LiveEntityName = LiveEntityName> = (
  change: LiveEntityChange<E>
) => void;

export interface LiveEntitiesView<E extends LiveEntityName = LiveEntityName> {
  /** The matching entities. Always empty without a snapshot: such subscriptions only deliver changes. */
  entities: ComputedRef<readonly DeepReadonly<LiveModel<E>>[]>;
  /** The snapshot arrived, or, without a snapshot, the subscription is active. */
  ready: ComputedRef<boolean>;
  error: ComputedRef<unknown>;
  /**
   * Counts the times changes may have been missed, e.g. after a reconnect. Subscriptions without a snapshot
   * should reload what they watch when it changes.
   */
  resyncs: ComputedRef<number>;
}

export interface LiveEntitiesSubscription<
  E extends LiveEntityName = LiveEntityName,
> extends LiveEntitiesView<E> {
  unsubscribe(): void;
}

interface Entry {
  key: string;
  entity: string;
  /** `undefined` for the subscriptions the server adds by itself. */
  input?: LiveSubscription;
  consumers: number;
  ids: ShallowRef<string[]>;
  ready: ShallowRef<boolean>;
  error: ShallowRef<unknown>;
  resyncs: ShallowRef<number>;
  listeners: Set<LiveChangeListener>;
  /** The session the subscription was sent to, and the request. */
  sent?: { sessionId: string; request: Promise<void> };
}

interface EntityRecord {
  value: LiveModel;
  keys: Set<string>;
}

/**
 * Per-app identity map of synced entities, fed by one sync stream. Equal subscriptions are shared and
 * reference-counted; each entity has one reactive object, whichever subscriptions contain it.
 */
export function createLiveSync(transport: LiveSyncTransport, retryMs = 2000) {
  const records = shallowReactive(new Map<string, EntityRecord>());
  const entries = new Map<string, Entry>();
  let sessionId: string | undefined;
  let controller = new AbortController();
  let started = false;
  let disposed = false;

  for (const [entity, key] of [
    ['users', DEFAULT_LIVE_KEYS.user],
    ['workspaces', DEFAULT_LIVE_KEYS.workspaces],
  ] as const) {
    entries.set(key, createEntry(key, entity));
  }

  function createEntry(key: string, entity: string, input?: LiveSubscription): Entry {
    return {
      key,
      entity,
      input,
      consumers: 0,
      ids: shallowRef([]),
      ready: shallowRef(false),
      error: shallowRef(),
      resyncs: shallowRef(0),
      listeners: new Set(),
    };
  }

  const recordKey = (entity: string, id: string) => `${entity}:${id}`;

  function storeModel(entity: string, model: LiveModel, key: string) {
    const rk = recordKey(entity, model.id);
    let record = records.get(rk);
    if (!record) {
      record = { value: reactive({ ...model }) as LiveModel, keys: new Set() };
      records.set(rk, record);
    } else {
      // Keep the proxy identity while replacing its data, including fields the server removed.
      for (const field of Object.keys(record.value)) {
        if (!(field in model)) {
          Reflect.deleteProperty(record.value, field);
        }
      }
      Object.assign(record.value, model);
    }
    record.keys.add(key);
  }

  function release(entry: Entry, ids: readonly string[]) {
    for (const id of ids) {
      const rk = recordKey(entry.entity, id);
      const record = records.get(rk);
      record?.keys.delete(entry.key);
      if (record && !record.keys.size) {
        records.delete(rk);
      }
    }
  }

  function clear(entry: Entry) {
    release(entry, entry.ids.value);
    entry.ids.value = [];
    entry.ready.value = false;
  }

  /** Without a snapshot, an entry holds no entities: its consumers handle changes themselves. */
  const keepsEntities = (entry: Entry) => entry.input?.snapshot !== false;

  function emit(entry: Entry, change: LiveEntityChange) {
    for (const listener of entry.listeners) {
      listener(change);
    }
  }

  function resync(entry: Entry) {
    entry.resyncs.value++;
    emit(entry, { type: 'resync' });
  }

  function apply(message: LiveSyncMessage) {
    switch (message.kind) {
      case 'sync.snapshot': {
        const entry = entries.get(message.key);
        if (!entry) return;
        const ids = message.models.map((model) => {
          storeModel(message.entity, model, entry.key);
          return model.id;
        });
        const next = new Set(ids);
        release(
          entry,
          entry.ids.value.filter((id) => !next.has(id))
        );
        entry.ids.value = ids;
        entry.ready.value = true;
        entry.error.value = undefined;
        return;
      }
      case 'sync.upsert':
        for (const key of message.keys) {
          const entry = entries.get(key);
          if (!entry) continue;
          if (keepsEntities(entry)) {
            storeModel(message.entity, message.model, key);
            if (!entry.ids.value.includes(message.model.id)) {
              entry.ids.value = [...entry.ids.value, message.model.id];
            }
          }
          const record = records.get(recordKey(message.entity, message.model.id));
          emit(entry, { type: 'upsert', model: readonly(record?.value ?? message.model) });
        }
        return;
      case 'sync.remove':
        for (const key of message.keys) {
          const entry = entries.get(key);
          if (!entry) continue;
          if (entry.ids.value.includes(message.id)) {
            entry.ids.value = entry.ids.value.filter((id) => id !== message.id);
            release(entry, [message.id]);
          } else if (keepsEntities(entry)) {
            // Removes may reach subscriptions that don't hold the row.
            continue;
          }
          emit(entry, { type: 'remove', id: message.id });
        }
        return;
      case 'sync.resync':
        for (const key of message.keys) {
          const entry = entries.get(key);
          if (entry) {
            resync(entry);
          }
        }
        return;
      case 'sync.closed': {
        const entry = entries.get(message.key);
        if (!entry) return;
        clear(entry);
        entry.error.value = Object.assign(new Error(message.message ?? message.code), {
          code: message.code,
        });
        return;
      }
    }
  }

  function send(entry: Entry, session: string) {
    const input = entry.input;
    if (!input) return;
    const resubscribe = entry.sent !== undefined;
    const request = transport
      .subscribe({
        sessionId: session,
        key: entry.key,
        entity: input.entity,
        scope: input.scope,
        params: input.params ?? {},
        filter: input.filter as LiveSubscribeInput['filter'],
        snapshot: input.snapshot,
      })
      .then(() => {
        if (entries.get(entry.key) !== entry || sessionId !== session) return;
        if (input.snapshot === false) {
          entry.ready.value = true;
          // Changes between the old and the new session are lost.
          if (resubscribe) {
            resync(entry);
          }
        }
      })
      .catch((error: unknown) => {
        if (entries.get(entry.key) !== entry || sessionId !== session) return;
        clear(entry);
        entry.error.value = error;
      });
    entry.sent = { sessionId: session, request };
  }

  async function run(signal: AbortSignal) {
    while (!signal.aborted) {
      try {
        const stream = await transport.open(signal);
        for await (const message of stream) {
          if (signal.aborted) return; // An old session must never write after a reset.
          if (message.kind === 'sync.ready') {
            sessionId = message.sessionId;
            for (const entry of entries.values()) {
              send(entry, message.sessionId);
            }
          } else {
            apply(message);
          }
        }
        if (!signal.aborted) throw new Error('Live sync disconnected');
      } catch (error) {
        if (signal.aborted) return;
        console.debug('Live sync lost, reconnecting', error);
      }
      sessionId = undefined;
      for (const entry of entries.values()) {
        entry.ready.value = false;
      }
      await retryDelay(retryMs, signal);
    }
  }

  function start() {
    if (started || disposed) return;
    started = true;
    void run(controller.signal);
  }

  function view<E extends LiveEntityName>(
    entry: Entry,
    active: () => boolean = () => true
  ): LiveEntitiesView<E> {
    return {
      entities: computed(() =>
        (active() ? entry.ids.value : []).flatMap((id) => {
          const record = records.get(recordKey(entry.entity, id));
          return record ? [readonly(record.value)] : [];
        })
      ) as unknown as LiveEntitiesView<E>['entities'],
      ready: computed(() => active() && entry.ready.value),
      error: computed(() => (active() ? entry.error.value : undefined)),
      resyncs: computed(() => entry.resyncs.value),
    };
  }

  /** Subscribes; `onChange` receives every change of this subscription until `unsubscribe()`. */
  function subscribe<E extends LiveEntityName>(
    input: LiveSubscription<E>,
    onChange?: LiveChangeListener<E>
  ): LiveEntitiesSubscription<E> {
    if (disposed) throw new Error('Live sync has been disposed');
    start();
    // Detach from caller-owned reactive arrays; changing a filter is handled by the composable's watcher.
    const copy = JSON.parse(JSON.stringify(input)) as LiveSubscription;
    const key = liveSubscriptionKey(copy);
    let entry = entries.get(key);
    if (!entry) {
      entry = createEntry(key, copy.entity, copy);
      entries.set(key, entry);
      if (sessionId) {
        send(entry, sessionId);
      }
    }
    entry.consumers++;
    const listener = onChange as LiveChangeListener | undefined;
    if (listener) {
      entry.listeners.add(listener);
    }
    const shared = entry;
    const unsubscribed = shallowRef(false);
    return {
      ...view<E>(shared, () => !unsubscribed.value),
      unsubscribe() {
        if (unsubscribed.value) return;
        unsubscribed.value = true;
        if (listener) {
          shared.listeners.delete(listener);
        }
        if (--shared.consumers) return;
        entries.delete(key);
        clear(shared);
        const sent = shared.sent;
        if (sent && sent.sessionId === sessionId) {
          // After the subscribe request, so the server can't receive them in the wrong order.
          void sent.request.finally(() =>
            transport.unsubscribe({ sessionId: sent.sessionId, key }).catch(() => undefined)
          );
        }
      },
    };
  }

  /** Called on authentication changes: drops all data immediately, then starts a new session. */
  function reset() {
    controller.abort();
    controller = new AbortController();
    sessionId = undefined;
    for (const entry of entries.values()) {
      clear(entry);
      entry.error.value = undefined;
      entry.sent = undefined;
    }
    records.clear();
    if (started && !disposed) {
      void run(controller.signal);
    }
  }

  function dispose() {
    disposed = true;
    controller.abort();
    for (const entry of entries.values()) {
      entry.ids.value = [];
      entry.ready.value = false;
    }
    entries.clear();
    records.clear();
  }

  return {
    start,
    subscribe,
    reset,
    dispose,
    /** The signed-in user, synced by default. */
    user: view<'users'>(entries.get(DEFAULT_LIVE_KEYS.user)!),
    /** The signed-in user's workspaces, synced by default. */
    workspaces: view<'workspaces'>(entries.get(DEFAULT_LIVE_KEYS.workspaces)!),
  };
}

export type LiveSync = ReturnType<typeof createLiveSync>;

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
