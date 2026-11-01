import { randomUUID } from 'node:crypto';
import { EventPublisher } from '@orpc/server';
import type { LiveEntityTable, LiveReadyEvent, WorkspaceLiveEvent, UserLiveEvent } from '@/shared';

/**
 * Local fan-out to connected clients. Content changes originate from database notifications.
 * Custom module/user events published here remain local to this server.
 */
export class LiveBus {
  readonly entitySource = randomUUID();
  entityRevision = 0;
  private readonly entities = new EventPublisher<Record<string, { revision: number; resync?: boolean }>>();
  private readonly entitySubscribers = new Map<string, number>();
  private readonly workspaces = new EventPublisher<Record<string, WorkspaceLiveEvent | LiveReadyEvent>>();
  private readonly workspaceSubscribers = new Map<string, number>();
  private readonly users = new EventPublisher<Record<string, UserLiveEvent>>();

  subscribeEntities(table: LiveEntityTable, wid: string, signal?: AbortSignal) {
    const topic = `${table}:${wid}`;
    return trackSubscription(this.entities.subscribe(topic, { signal }), this.entitySubscribers, topic, signal);
  }

  invalidateEntities(table: LiveEntityTable, wid: string) {
    this.entities.publish(`${table}:${wid}`, { revision: ++this.entityRevision });
  }

  publishWorkspaceEvent<TEvent extends WorkspaceLiveEvent>(event: TEvent) {
    this.workspaces.publish(event.wid, event);
  }

  publishUserEvent<TEvent extends UserLiveEvent>(event: TEvent) {
    this.users.publish(event.uid, event);
  }

  /** Registers the subscription immediately; events published afterwards are buffered until read. */
  subscribeWorkspace(wid: string, signal?: AbortSignal) {
    return trackSubscription(this.workspaces.subscribe(wid, { signal }), this.workspaceSubscribers, wid, signal);
  }

  /** Notification gaps cannot be replayed; clients must replace their snapshot. */
  resyncWorkspaces() {
    for (const wid of this.workspaceSubscribers.keys()) {
      this.workspaces.publish(wid, { kind: 'live.ready' });
    }
    for (const topic of this.entitySubscribers.keys()) {
      this.entities.publish(topic, { revision: ++this.entityRevision, resync: true });
    }
  }

  subscribeUser(uid: string, signal?: AbortSignal) {
    return this.users.subscribe(uid, { signal });
  }

  /** Number of workspaces and users with at least one subscriber. */
  get topicCount() {
    return this.workspaces.size + this.users.size + this.entities.size;
  }
}

/** Explicit return also cleans up iterators whose first next() was never called (e.g. failed snapshots). */
function trackSubscription<T>(events: AsyncIterableIterator<T>, counts: Map<string, number>, key: string,
  signal?: AbortSignal): AsyncIterableIterator<T> {
  let cleaned = signal?.aborted ?? false;
  if (!cleaned) {
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    signal?.removeEventListener('abort', cleanup);
    const remaining = (counts.get(key) ?? 1) - 1;
    if (remaining) {
      counts.set(key, remaining);
    } else {
      counts.delete(key);
    }
  }
  if (!cleaned) {
    signal?.addEventListener('abort', cleanup, { once: true });
  }
  return {
    [Symbol.asyncIterator]() { return this; },
    async next() {
      try {
        const result = await events.next();
        if (result.done) {
          cleanup();
        }
        return result;
      } catch (error) { cleanup(); throw error; }
    },
    async return() {
      cleanup();
      return events.return ? events.return() : { done: true, value: undefined };
    },
  };
}
