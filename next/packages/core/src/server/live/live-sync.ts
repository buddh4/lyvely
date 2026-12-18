import { randomUUID } from 'node:crypto';
import { ORPCError } from '@orpc/server';
import { and, eq } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import {
  DEFAULT_LIVE_KEYS,
  matchesDNF,
  type EntityDNF,
  type LiveModel,
  type LiveSyncMessage,
} from '@/shared';
import type { Db } from '../db/database';
import type { Logger } from '../platform/logger';
import {
  LiveEntity,
  type LiveAccessValues,
  type LiveChange,
  type LiveEntityDefinition,
  type LiveScope,
  type LiveViewer,
} from './live-entity';

const MAX_SNAPSHOT = 1000;
const MAX_SUBSCRIPTIONS = 200;
/** A session whose client stopped reading is closed; the client reconnects and loads fresh snapshots. */
const MAX_QUEUED = 10_000;

interface Subscription {
  key: string;
  session: LiveSession;
  entity: LiveEntity;
  scope: LiveScope<any, any, any, any>;
  params: unknown;
  filter: EntityDNF;
  snapshot: boolean;
  access: unknown;
  partition: string;
}

export interface SubscribeOptions {
  key: string;
  entity: string;
  scope: string;
  params?: Record<string, unknown>;
  filter?: EntityDNF;
  snapshot?: boolean;
}

/** One client's subscriptions and the ordered messages for it. */
export class LiveSession {
  readonly id = randomUUID();
  readonly subscriptions = new Map<string, Subscription>();
  private queue: LiveSyncMessage[] = [];
  private wake?: () => void;
  private closed = false;

  constructor(readonly viewer: LiveViewer) {}

  get isClosed() {
    return this.closed;
  }

  push(message: LiveSyncMessage) {
    if (this.closed) return;
    if (this.queue.length >= MAX_QUEUED) {
      this.close();
      return;
    }
    this.queue.push(message);
    this.wake?.();
  }

  close() {
    this.closed = true;
    this.wake?.();
  }

  async *messages(signal?: AbortSignal): AsyncGenerator<LiveSyncMessage> {
    const abort = () => this.wake?.();
    signal?.addEventListener('abort', abort, { once: true });
    try {
      while (!signal?.aborted) {
        if (this.queue.length) {
          const batch = this.queue;
          this.queue = [];
          yield* batch;
          continue;
        }
        if (this.closed) return;
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
        this.wake = undefined;
      }
    } finally {
      signal?.removeEventListener('abort', abort);
    }
  }
}

/**
 * Keeps clients' subscriptions up to date. Each database change is matched in memory against the subscriptions
 * of its entity and partition, and only matching sessions receive the changed row. Nothing is kept per row: the
 * server doesn't know which rows a client holds, so removes may reach subscriptions that don't hold the row.
 */
export class LiveSync {
  constructor(readonly log: Logger) {}

  private readonly entities = new Map<string, LiveEntity>();
  private readonly sessions = new Map<string, LiveSession>();
  /** Subscriptions by entity and partition; `*` holds unpartitioned ones. */
  private readonly index = new Map<string, Map<string, Set<Subscription>>>();
  /** Tables whose changes can revalidate subscriptions. */
  private readonly revalidatingTables = new Set<string>();
  private tail: Promise<unknown> = Promise.resolve();

  register(definition: LiveEntityDefinition) {
    if (this.entities.has(definition.name)) {
      throw new Error(`Live entity "${definition.name}" is already registered`);
    }
    this.entities.set(definition.name, new LiveEntity(definition));
    for (const scope of Object.values(definition.scopes)) {
      for (const table of scope.revalidate?.tables ?? []) {
        this.revalidatingTables.add(table);
      }
    }
  }

  /**
   * Runs tasks one at a time, in order. Changes, snapshots and subscription updates share this queue, so a
   * session receives row states in the order they were read.
   */
  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(task);
    this.tail = result.catch(() => undefined);
    return result;
  }

  /** Opens a session; signed-in viewers are subscribed to their user and workspaces. */
  async openSession(viewer: LiveViewer): Promise<LiveSession> {
    const session = new LiveSession(viewer);
    this.sessions.set(session.id, session);
    session.push({ kind: 'sync.ready', sessionId: session.id });
    if (viewer.user) {
      try {
        await this.subscribe(session, {
          key: DEFAULT_LIVE_KEYS.user,
          entity: 'users',
          scope: 'me',
        });
        await this.subscribe(session, {
          key: DEFAULT_LIVE_KEYS.workspaces,
          entity: 'workspaces',
          scope: 'mine',
        });
      } catch (error) {
        this.closeSession(session);
        throw error;
      }
    }
    return session;
  }

  closeSession(session: LiveSession) {
    for (const key of [...session.subscriptions.keys()]) {
      this.remove(session, key);
    }
    this.sessions.delete(session.id);
    session.close();
  }

  /** The session, if it exists and belongs to the same sign-in. */
  findSession(
    id: string,
    userId: string | undefined,
    authSessionId?: string
  ): LiveSession | undefined {
    const session = this.sessions.get(id);
    return session &&
      session.viewer.user?.id === userId &&
      session.viewer.authSessionId === authSessionId
      ? session
      : undefined;
  }

  get sessionCount() {
    return this.sessions.size;
  }

  /** Adds or replaces a subscription. Its snapshot is queued before any later change. */
  subscribe(session: LiveSession, options: SubscribeOptions): Promise<void> {
    return this.run(async () => {
      if (session.isClosed) throw new ORPCError('NOT_FOUND', { message: 'Live session closed' });
      if (
        !session.subscriptions.has(options.key) &&
        session.subscriptions.size >= MAX_SUBSCRIPTIONS
      ) {
        throw new ORPCError('BAD_REQUEST', {
          message: `A live session may have at most ${MAX_SUBSCRIPTIONS} subscriptions`,
        });
      }
      const entity = this.entities.get(options.entity);
      if (!entity) {
        throw new ORPCError('BAD_REQUEST', { message: `Unknown live entity ${options.entity}` });
      }
      const scopes = entity.definition.scopes;
      const scope = Object.hasOwn(scopes, options.scope) ? scopes[options.scope] : undefined;
      if (!scope) {
        throw new ORPCError('BAD_REQUEST', {
          message: `Unknown scope ${options.entity}.${options.scope}`,
        });
      }
      const params = scope.params.safeParse(options.params ?? {});
      if (!params.success) {
        throw new ORPCError('BAD_REQUEST', {
          message: `Invalid params of ${options.entity}.${options.scope}`,
        });
      }
      const filter = entity.parseFilter(options.filter ?? [{}]);

      const access = await scope.authorize(session.viewer, params.data);
      if (access === null) throw new ORPCError('NOT_FOUND');

      this.remove(session, options.key);
      const subscription: Subscription = {
        key: options.key,
        session,
        entity,
        scope,
        params: params.data,
        filter,
        snapshot: options.snapshot ?? true,
        access,
        partition:
          (entity.definition.partitionField && scope.partition?.(params.data, session.viewer)) ||
          '*',
      };
      this.add(subscription);
      if (subscription.snapshot) {
        try {
          await this.sendSnapshot(subscription);
        } catch (error) {
          this.remove(session, options.key);
          throw error;
        }
      }
    });
  }

  unsubscribe(session: LiveSession, key: string): Promise<void> {
    return this.run(async () => this.remove(session, key));
  }

  /**
   * Applies a database change: revalidates affected subscriptions, then sends the row to every subscription it
   * matches now. Must run inside `run`. A subscription is told to remove the row if
   * - its viewer could see the row before but no longer may (deleted, or its access values changed), or
   * - its viewer still may see the row, but it stopped matching because a column of the filter changed.
   *
   * Viewers who couldn't see the row before learn nothing. Returns the changed row as it is now, or `undefined`
   * if it is gone.
   */
  async dispatch(change: LiveChange, db: Db): Promise<Record<string, unknown> | undefined> {
    if (this.revalidatingTables.has(change.table)) {
      for (const subscription of this.allSubscriptions()) {
        const { revalidate } = subscription.scope;
        if (
          revalidate?.tables.includes(change.table) &&
          revalidate.when(change, subscription.params, subscription.session.viewer)
        ) {
          await this.revalidate(subscription);
        }
      }
    }

    const entity = this.entities.get(change.table);
    const id = (change.current ?? change.previous)?.id;
    if (!entity || typeof id !== 'string') return undefined;
    entity.assertAccessValues(change);

    // The row is read now, not taken from the notification: a later change may already have committed, and
    // only the current state may be sent. Its own notification follows and is matched again.
    let row: Record<string, unknown> | undefined;
    if (change.current && !change.current.deleted) {
      [row] = await db
        .select()
        .from(entity.definition.table as PgTable)
        .where(eq(entity.id, id))
        .limit(1);
      if (row && entity.isDeleted(row)) {
        row = undefined;
      }
    }
    const previous = change.previous && !change.previous.deleted ? change.previous : null;
    const current = row ? entity.accessValuesOf(row) : null;
    const changed = entity.changedProperties(change);

    const updates = new Map<
      LiveSession,
      { upserts: Map<string, { keys: string[]; model: LiveModel }>; removes: string[] }
    >();
    const updateOf = (session: LiveSession) => {
      let update = updates.get(session);
      if (!update) {
        update = { upserts: new Map(), removes: [] };
        updates.set(session, update);
      }
      return update;
    };
    for (const subscription of this.candidates(entity, [previous, change.current, current])) {
      const sawBefore = this.canSee(subscription, previous);
      if (row && this.canSee(subscription, current)) {
        if (matchesDNF(row, subscription.filter)) {
          const update = updateOf(subscription.session);
          const model = this.toModel(subscription, row);
          const serialized = JSON.stringify(model);
          const upsert = update.upserts.get(serialized) ?? { keys: [], model };
          upsert.keys.push(subscription.key);
          update.upserts.set(serialized, upsert);
        } else if (sawBefore && changed && filters(subscription.filter, changed)) {
          updateOf(subscription.session).removes.push(subscription.key);
        }
      } else if (sawBefore) {
        // The filter can't be evaluated on the row as it was, so it may or may not have matched.
        updateOf(subscription.session).removes.push(subscription.key);
      }
    }

    for (const [session, { upserts, removes }] of updates) {
      for (const { keys, model } of upserts.values()) {
        session.push({ kind: 'sync.upsert', keys, entity: entity.name, model });
      }
      if (removes.length) {
        session.push({ kind: 'sync.remove', keys: removes, entity: entity.name, id });
      }
    }
    return row;
  }

  /** After missed notifications: reloads every snapshot and tells clients which other subscriptions to reload. */
  resync(): Promise<void> {
    return this.run(() => this.resyncNow());
  }

  /** `resync` for callers already inside `run`. */
  async resyncNow() {
    for (const session of this.sessions.values()) {
      const keys = [...session.subscriptions.values()].filter((s) => !s.snapshot).map((s) => s.key);
      if (keys.length) {
        session.push({ kind: 'sync.resync', keys });
      }
    }
    for (const subscription of this.allSubscriptions()) {
      if (subscription.snapshot) {
        await this.revalidate(subscription);
      }
    }
  }

  /** Whether the subscription's viewer may see a row with these access values. */
  private canSee(subscription: Subscription, values: LiveAccessValues | null): boolean {
    if (!values) return false;
    const { scope, params, access, session } = subscription;
    return scope.matches(values, params, access, session.viewer);
  }

  private toModel(subscription: Subscription, row: Record<string, unknown>): LiveModel {
    const { scope, entity, access, session } = subscription;
    return scope.toModel
      ? scope.toModel(row, access, session.viewer)
      : entity.definition.toModel!(row, session.viewer);
  }

  private async sendSnapshot(subscription: Subscription) {
    const { entity, scope, params, access, filter, session } = subscription;
    const rows: Record<string, unknown>[] = await session.viewer.db
      .select()
      .from(entity.definition.table as PgTable)
      .where(
        and(
          scope.where(params, access, session.viewer),
          entity.notDeleted(),
          entity.whereDNF(filter)
        )
      )
      .orderBy(entity.id)
      .limit(MAX_SNAPSHOT + 1);
    if (rows.length > MAX_SNAPSHOT) {
      throw new ORPCError('BAD_REQUEST', {
        message: `Live subscription matches more than ${MAX_SNAPSHOT} rows; narrow the filter`,
      });
    }
    session.push({
      kind: 'sync.snapshot',
      key: subscription.key,
      entity: entity.name,
      models: rows.map((row) => this.toModel(subscription, row)),
    });
  }

  /** Authorizes a subscription again; it is closed if access was lost, otherwise reloaded. */
  private async revalidate(subscription: Subscription) {
    const { session, key } = subscription;
    try {
      const access = await subscription.scope.authorize(session.viewer, subscription.params);
      if (access === null) throw new ORPCError('NOT_FOUND');
      subscription.access = access;
      if (subscription.snapshot) {
        await this.sendSnapshot(subscription);
      } else {
        session.push({ kind: 'sync.resync', keys: [key] });
      }
    } catch (error) {
      this.remove(session, key);
      const code = error instanceof ORPCError ? error.code : 'INTERNAL_SERVER_ERROR';
      session.push({
        kind: 'sync.closed',
        key,
        code,
        message: error instanceof Error ? error.message : undefined,
      });
      if (!(error instanceof ORPCError)) {
        this.log.error({ err: error }, `Live subscription ${key} failed`);
      }
    }
  }

  private add(subscription: Subscription) {
    subscription.session.subscriptions.set(subscription.key, subscription);
    let partitions = this.index.get(subscription.entity.name);
    if (!partitions) {
      partitions = new Map();
      this.index.set(subscription.entity.name, partitions);
    }
    let bucket = partitions.get(subscription.partition);
    if (!bucket) {
      bucket = new Set();
      partitions.set(subscription.partition, bucket);
    }
    bucket.add(subscription);
  }

  private remove(session: LiveSession, key: string) {
    const subscription = session.subscriptions.get(key);
    if (!subscription) return;
    session.subscriptions.delete(key);
    const partitions = this.index.get(subscription.entity.name);
    const bucket = partitions?.get(subscription.partition);
    bucket?.delete(subscription);
    if (bucket && !bucket.size) {
      partitions!.delete(subscription.partition);
    }
  }

  private candidates(entity: LiveEntity, rows: (LiveAccessValues | null)[]): Set<Subscription> {
    const partitions = this.index.get(entity.name);
    if (!partitions) return new Set();
    const field = entity.definition.partitionField;
    if (!field) return new Set([...partitions.values()].flatMap((bucket) => [...bucket]));
    const result = new Set(partitions.get('*'));
    for (const row of rows) {
      const partition = row?.[field];
      if (typeof partition === 'string') {
        for (const subscription of partitions.get(partition) ?? []) {
          result.add(subscription);
        }
      }
    }
    return result;
  }

  private *allSubscriptions(): Generator<Subscription> {
    for (const session of [...this.sessions.values()]) {
      yield* [...session.subscriptions.values()];
    }
  }
}

/** Whether the filter reads one of these row properties. */
function filters(filter: EntityDNF, properties: ReadonlySet<string>): boolean {
  return filter.some((clause) => Object.keys(clause).some((property) => properties.has(property)));
}
