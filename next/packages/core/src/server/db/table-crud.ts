import { AsyncLocalStorage } from 'node:async_hooks';
import { and, eq, getTableColumns, getTableName, isNull, sql, type SQL } from 'drizzle-orm';
import {
  PgTransaction,
  type AnyPgColumn,
  type IndexColumn,
  type PgInsertValue,
  type PgTable,
  type PgUpdateSetSource,
} from 'drizzle-orm/pg-core';
import type { Db } from './database';
import {
  defineEvent,
  type EmitOptions,
  type EventBus,
  type EventDefinition,
} from '../platform/events';
import { currentActor, runWithActor, type SessionUser } from '../rpc/context';

export type TableEventAction = 'created' | 'updated' | 'deleted';

export type AfterCommitCallback = (db: Db) => void | Promise<void>;
export type AfterCommitFn = (callback: AfterCommitCallback) => void;

export interface TableEventPayload<TTable extends PgTable> {
  db: Db;
  row: TTable['$inferSelect'];
  /** Signed-in user triggering the write, if any (from RPC context or `crudTransaction` options). */
  actor: SessionUser | null;
  /**
   * Schedules a post-commit side effect (notifications, WebSocket publishes, emails).
   * Runs with the non-transactional root `db` only after the outermost transaction commits,
   * and is discarded if the transaction (or inner savepoint) rolls back.
   */
  afterCommit: AfterCommitFn;
}

export interface TableDeleteEventPayload<TTable extends PgTable> extends TableEventPayload<TTable> {
  /** `true` when emitted by `crud.softDelete`, `false` when emitted by a hard `crud.delete`. */
  soft: boolean;
}

export type TableEventPayloadFor<
  TTable extends PgTable,
  TAction extends TableEventAction,
> = TAction extends 'deleted' ? TableDeleteEventPayload<TTable> : TableEventPayload<TTable>;

export type IdTable = PgTable & { id: AnyPgColumn };
export type SoftDeletableTable = PgTable & { deletedAt: AnyPgColumn };

export interface CrudWriteOptions extends EmitOptions {
  /** Extra SQL guard combined with the primary `id` or `where` condition via `AND`. */
  where?: SQL;
}

export interface CrudSoftDeleteOptions extends CrudWriteOptions {
  /**
   * Timestamp to store in `deletedAt`. Defaults to `new Date()`. Pass the parent row's `deletedAt` when
   * forwarding a soft-delete so cascaded rows share the exact deletion timestamp.
   */
  deletedAt?: Date;
  /** User id to store in `deletedBy` if the table has that column. Defaults to `currentActor()?.id ?? null`. */
  deletedBy?: string | null;
}

export interface CrudInsertOptions extends EmitOptions {
  /** Skip conflicting rows (`ON CONFLICT DO NOTHING`) and emit `'created'` only for inserted rows. */
  ignoreConflicts?: boolean;
}

export interface CrudTransactionOptions extends EmitOptions {
  /** Overrides the ambient RPC actor for events emitted inside this transaction. */
  actor?: SessionUser | null;
}

/** Insert input where `createdBy` becomes optional because `tableCrud` auto-populates it from `currentActor()`. */
export type CrudInsertValue<TTable extends PgTable> =
  'createdBy' extends keyof PgInsertValue<TTable>
    ? Omit<PgInsertValue<TTable>, 'createdBy'> & { createdBy?: PgInsertValue<TTable>['createdBy'] }
    : PgInsertValue<TTable>;

export interface CrudEmitOptions extends EmitOptions {
  /** For `'deleted'` events, marks whether the deletion was a soft delete (defaults to `false`). */
  soft?: boolean;
}

export interface UpsertConflict<TTable extends PgTable> {
  target: IndexColumn | IndexColumn[];
  /** Columns to update on conflict. Defaults to `values` minus `target` columns and `id`/`createdAt`/`createdBy`. */
  set?: PgUpdateSetSource<TTable>;
}

export interface UpsertInput<TTable extends PgTable> {
  values: CrudInsertValue<TTable>;
  onConflict: UpsertConflict<TTable>;
}

interface TransactionStore {
  rootDb: Db;
  callbacks: AfterCommitCallback[];
}

const txStores = new WeakMap<Db, TransactionStore>();
const txStorage = new AsyncLocalStorage<TransactionStore>();

/**
 * Schedules a callback to run with the root `db` after the active outermost `crudTransaction` commits.
 * Discarded if the transaction (or enclosing savepoint) rolls back.
 */
export function afterCommit(callback: AfterCommitCallback): void {
  const store = txStorage.getStore();
  if (!store) {
    throw new Error('afterCommit() can only be called inside a crudTransaction');
  }
  store.callbacks.push(callback);
}

/**
 * Returns the event definition for a table's CRUD action (`table.<tableName>.<action>`).
 * Emitters and listeners both call this with the same Drizzle table — no separate event definition needed.
 */
export function tableEvent<TTable extends PgTable, TAction extends TableEventAction>(
  table: TTable,
  action: TAction
): EventDefinition<TableEventPayloadFor<TTable, TAction>> {
  return defineEvent<TableEventPayloadFor<TTable, TAction>>(
    `table.${getTableName(table)}.${action}`
  );
}

export interface TableCrud {
  insert<TTable extends PgTable>(
    table: TTable,
    values: CrudInsertValue<TTable>,
    options: CrudInsertOptions & { ignoreConflicts: true }
  ): Promise<TTable['$inferSelect'] | undefined>;
  insert<TTable extends PgTable>(
    table: TTable,
    values: CrudInsertValue<TTable>,
    options?: Omit<CrudInsertOptions, 'ignoreConflicts'> & { ignoreConflicts?: false }
  ): Promise<TTable['$inferSelect']>;
  insert<TTable extends PgTable>(
    table: TTable,
    values: CrudInsertValue<TTable>[],
    options?: CrudInsertOptions
  ): Promise<TTable['$inferSelect'][]>;

  update<TTable extends IdTable>(
    table: TTable,
    id: string,
    values: PgUpdateSetSource<TTable>,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'] | undefined>;
  update<TTable extends PgTable>(
    table: TTable,
    where: SQL | undefined,
    values: PgUpdateSetSource<TTable>,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'][]>;

  delete<TTable extends IdTable>(
    table: TTable,
    id: string,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'] | undefined>;
  delete<TTable extends PgTable>(
    table: TTable,
    where: SQL | undefined,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'][]>;

  /** Sets `deletedAt` (defaults to `now()`) on rows where `deletedAt IS NULL` and emits `tableEvent(table, 'deleted')`. */
  softDelete<TTable extends IdTable & SoftDeletableTable>(
    table: TTable,
    id: string,
    options?: CrudSoftDeleteOptions
  ): Promise<TTable['$inferSelect'] | undefined>;
  softDelete<TTable extends SoftDeletableTable>(
    table: TTable,
    where: SQL | undefined,
    options?: CrudSoftDeleteOptions
  ): Promise<TTable['$inferSelect'][]>;

  /**
   * Inserts a row or updates it on conflict, emitting `'created'` or `'updated'` from PostgreSQL's `xmax = 0`
   * rather than a racy prior existence check.
   */
  upsert<TTable extends PgTable>(
    table: TTable,
    input: UpsertInput<TTable>,
    options?: EmitOptions
  ): Promise<TTable['$inferSelect']>;

  /** Emits `tableEvent(table, action)` for a row written with a custom query. */
  emit<TTable extends PgTable>(
    table: TTable,
    action: TableEventAction,
    row: TTable['$inferSelect'],
    options?: CrudEmitOptions
  ): Promise<void>;
}

export type EventSource = EventBus | { events: EventBus };

function resolveEvents(source: EventSource): EventBus {
  return 'events' in source ? source.events : source;
}

async function flushAfterCommit(callbacks: AfterCommitCallback[], db: Db, events: EventBus) {
  for (const callback of callbacks) {
    try {
      await callback(db);
    } catch (err) {
      events.log.error({ err }, 'afterCommit callback failed');
    }
  }
}

function assertManagedTx(db: Db) {
  if (!txStores.has(db) && db instanceof PgTransaction) {
    throw new Error(
      'Cannot use tableCrud/crudTransaction inside an unmanaged Drizzle transaction; use crudTransaction for the outer transaction'
    );
  }
}

function withInsertAudit<TTable extends PgTable>(
  table: TTable,
  row: CrudInsertValue<TTable>,
  actorId: string | null
): PgInsertValue<TTable> {
  const columns = getTableColumns(table);
  if (!columns.createdBy) return row as PgInsertValue<TTable>;
  const record = row as Record<string, unknown>;
  if (record.createdBy !== undefined) return row as PgInsertValue<TTable>;
  if (actorId !== null) {
    return { ...record, createdBy: actorId } as PgInsertValue<TTable>;
  }
  if (columns.createdBy.notNull && !columns.createdBy.hasDefault) {
    throw new Error(`Missing createdBy for ${getTableName(table)} (no active actor)`);
  }
  return row as PgInsertValue<TTable>;
}

const INSERT_ONLY_COLUMNS = new Set(['id', 'createdAt', 'createdBy']);

function deriveUpsertSet<TTable extends PgTable>(
  table: TTable,
  values: CrudInsertValue<TTable>,
  onConflict: IndexColumn | IndexColumn[]
): PgUpdateSetSource<TTable> {
  const columns = getTableColumns(table);
  const targets = Array.isArray(onConflict) ? onConflict : [onConflict];
  const excluded = new Set(INSERT_ONLY_COLUMNS);
  for (const [key, col] of Object.entries(columns)) {
    if (targets.some((t) => t === col || ('name' in t && t.name === col.name))) {
      excluded.add(key);
    }
  }
  const derived: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values as Record<string, unknown>)) {
    if (!excluded.has(key) && value !== undefined) {
      derived[key] = value;
    }
  }
  return derived as PgUpdateSetSource<TTable>;
}

function withUpdateAudit<TTable extends PgTable>(
  table: TTable,
  values: PgUpdateSetSource<TTable>,
  actorId: string | null
): PgUpdateSetSource<TTable> {
  const columns = getTableColumns(table);
  if (!columns.updatedBy) return values;
  const record = values as Record<string, unknown>;
  if (record.updatedBy !== undefined) return values;
  if (actorId === null && columns.updatedBy.notNull) return values;
  return { ...record, updatedBy: actorId } as PgUpdateSetSource<TTable>;
}

/**
 * Creates CRUD helpers bound to `db` and `events` (or `platform`) that emit `tableEvent(table, action)` for every
 * inserted, updated, or deleted row. Pass an `id: string` for tables with an `id` column (implicitly
 * `eq(table.id, id)`), or a Drizzle `SQL` condition for arbitrary filters or join tables.
 */
export function tableCrud(
  db: Db,
  source: EventSource,
  defaultOptions: EmitOptions = {}
): TableCrud {
  assertManagedTx(db);
  const events = resolveEvents(source);

  async function emitRows<TTable extends PgTable, TAction extends TableEventAction>(
    table: TTable,
    action: TAction,
    rows: TTable['$inferSelect'][],
    options?: CrudEmitOptions
  ) {
    const event = tableEvent(table, action);
    const emitOptions: EmitOptions = {
      sequential: options?.sequential ?? defaultOptions.sequential,
      throwOnError: options?.throwOnError ?? defaultOptions.throwOnError,
    };
    const actor = currentActor();
    const store = txStores.get(db);
    const standaloneCallbacks: AfterCommitCallback[] = [];
    const scheduleAfterCommit: AfterCommitFn = store
      ? (callback) => store.callbacks.push(callback)
      : (callback) => standaloneCallbacks.push(callback);

    for (const row of rows) {
      const basePayload: TableEventPayload<TTable> = {
        db,
        row,
        actor,
        afterCommit: scheduleAfterCommit,
      };
      const payload = (
        action === 'deleted' ? { ...basePayload, soft: options?.soft ?? false } : basePayload
      ) as TableEventPayloadFor<TTable, TAction>;
      await events.emit(event, payload, emitOptions);
    }

    if (!store && standaloneCallbacks.length) {
      await flushAfterCommit(standaloneCallbacks, db, events);
    }
  }

  function buildCondition<TTable extends PgTable>(
    table: TTable,
    idOrWhere: string | SQL | undefined,
    extraWhere?: SQL
  ): SQL {
    const base =
      typeof idOrWhere === 'string' ? eq((table as unknown as IdTable).id, idOrWhere) : idOrWhere;
    if (!base) {
      throw new Error(`Missing where condition for ${getTableName(table)}`);
    }
    return extraWhere ? and(sql`(${base})`, sql`(${extraWhere})`)! : base;
  }

  async function insert<TTable extends PgTable>(
    table: TTable,
    values: CrudInsertValue<TTable> | CrudInsertValue<TTable>[],
    options?: CrudInsertOptions
  ): Promise<TTable['$inferSelect'] | TTable['$inferSelect'][] | undefined> {
    const { ignoreConflicts, ...emitOptions } = options ?? {};
    const isBatch = Array.isArray(values);
    const list = isBatch ? values : [values];
    if (list.length === 0) return [];
    const actorId = currentActor()?.id ?? null;
    const enriched = list.map((row) => withInsertAudit(table, row, actorId));
    const query = db.insert(table).values(enriched);
    const rows = (await (
      ignoreConflicts ? query.onConflictDoNothing() : query
    ).returning()) as TTable['$inferSelect'][];
    await emitRows(table, 'created', rows, emitOptions);
    return isBatch ? rows : rows[0];
  }

  async function update<TTable extends PgTable>(
    table: TTable,
    idOrWhere: string | SQL | undefined,
    values: PgUpdateSetSource<TTable>,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'] | TTable['$inferSelect'][] | undefined> {
    const { where: extraWhere, ...emitOptions } = options ?? {};
    const byId = typeof idOrWhere === 'string';
    const condition = buildCondition(table, idOrWhere, extraWhere);
    const actorId = currentActor()?.id ?? null;
    const rows = (await db
      .update(table)
      .set(withUpdateAudit(table, values, actorId))
      .where(condition)
      .returning()) as TTable['$inferSelect'][];
    await emitRows(table, 'updated', rows, emitOptions);
    return byId ? rows[0] : rows;
  }

  async function remove<TTable extends PgTable>(
    table: TTable,
    idOrWhere: string | SQL | undefined,
    options?: CrudWriteOptions
  ): Promise<TTable['$inferSelect'] | TTable['$inferSelect'][] | undefined> {
    const { where: extraWhere, ...emitOptions } = options ?? {};
    const byId = typeof idOrWhere === 'string';
    const condition = buildCondition(table, idOrWhere, extraWhere);
    const rows = (await db.delete(table).where(condition).returning()) as TTable['$inferSelect'][];
    await emitRows(table, 'deleted', rows, emitOptions);
    return byId ? rows[0] : rows;
  }

  async function softDelete<TTable extends SoftDeletableTable>(
    table: TTable,
    idOrWhere: string | SQL | undefined,
    options?: CrudSoftDeleteOptions
  ): Promise<TTable['$inferSelect'] | TTable['$inferSelect'][] | undefined> {
    const { where: extraWhere, deletedAt = new Date(), deletedBy, ...emitOptions } = options ?? {};
    const byId = typeof idOrWhere === 'string';
    const condition = and(
      sql`(${buildCondition(table, idOrWhere, extraWhere)})`,
      isNull(table.deletedAt)
    )!;
    const columns = getTableColumns(table);
    const actorId = currentActor()?.id ?? null;
    const patch: Record<string, unknown> = { deletedAt };
    if (columns.deletedBy) {
      patch.deletedBy = deletedBy !== undefined ? deletedBy : actorId;
    }
    if (columns.updatedBy && (actorId !== null || !columns.updatedBy.notNull)) {
      patch.updatedBy = actorId;
    }
    const rows = (await db
      .update(table)
      .set(patch as unknown as PgUpdateSetSource<TTable>)
      .where(condition)
      .returning()) as TTable['$inferSelect'][];
    await emitRows(table, 'deleted', rows, { ...emitOptions, soft: true });
    return byId ? rows[0] : rows;
  }

  async function upsert<TTable extends PgTable>(
    table: TTable,
    input: UpsertInput<TTable>,
    options?: EmitOptions
  ): Promise<TTable['$inferSelect']> {
    const actorId = currentActor()?.id ?? null;
    const baseSet =
      input.onConflict.set ?? deriveUpsertSet(table, input.values, input.onConflict.target);
    const set = withUpdateAudit(table, baseSet, actorId);
    if (Object.keys(set).length === 0) {
      throw new Error(
        `Upsert on ${getTableName(table)} has no updatable columns; provide \`onConflict.set\` or use insert(..., { ignoreConflicts: true })`
      );
    }
    const [result] = (await db
      .insert(table)
      .values(withInsertAudit(table, input.values, actorId))
      .onConflictDoUpdate({ target: input.onConflict.target, set })
      .returning({
        ...getTableColumns(table),
        __inserted: sql<boolean>`xmax = 0`,
      })) as (TTable['$inferSelect'] & { __inserted: boolean })[];
    if (!result) {
      throw new Error(`Upsert on ${getTableName(table)} returned no row`);
    }
    const { __inserted, ...row } = result;
    const typedRow = row as unknown as TTable['$inferSelect'];
    await emitRows(table, __inserted ? 'created' : 'updated', [typedRow], options);
    return typedRow;
  }

  async function emit<TTable extends PgTable>(
    table: TTable,
    action: TableEventAction,
    row: TTable['$inferSelect'],
    options?: CrudEmitOptions
  ): Promise<void> {
    await emitRows(table, action, [row], options);
  }

  return {
    insert: insert as TableCrud['insert'],
    update: update as TableCrud['update'],
    delete: remove as TableCrud['delete'],
    softDelete: softDelete as TableCrud['softDelete'],
    upsert,
    emit,
  };
}

export interface CrudTransactionContext {
  crud: TableCrud;
  tx: Db;
  afterCommit: AfterCommitFn;
}

/**
 * Runs `fn` inside a database transaction with a `TableCrud` bound to `tx`. Defaults to
 * `{ sequential: true, throwOnError: true }` so any failing handler rolls the transaction back.
 *
 * `afterCommit` callbacks scheduled inside `fn` (or nested `crudTransaction`s) are buffered per savepoint
 * and flushed with the root `db` only after the outermost transaction commits.
 */
export async function crudTransaction<T>(
  db: Db,
  source: EventSource,
  fn: (ctx: CrudTransactionContext) => Promise<T>,
  options: CrudTransactionOptions = {}
): Promise<T> {
  const events = resolveEvents(source);
  const emitOptions: EmitOptions = {
    sequential: options.sequential ?? true,
    throwOnError: options.throwOnError ?? true,
  };

  const execute = async (): Promise<T> => {
    const outer = txStores.get(db);
    if (outer) {
      const nestedCallbacks: AfterCommitCallback[] = [];
      const store: TransactionStore = { rootDb: outer.rootDb, callbacks: nestedCallbacks };
      const schedule: AfterCommitFn = (callback) => {
        nestedCallbacks.push(callback);
      };
      const result = await db.transaction((tx) => {
        txStores.set(tx, store);
        return txStorage.run(store, () =>
          fn({ crud: tableCrud(tx, events, emitOptions), tx, afterCommit: schedule })
        );
      });
      outer.callbacks.push(...nestedCallbacks);
      return result;
    }

    assertManagedTx(db);

    const callbacks: AfterCommitCallback[] = [];
    const store: TransactionStore = { rootDb: db, callbacks };
    const schedule: AfterCommitFn = (callback) => {
      callbacks.push(callback);
    };
    const result = await db.transaction((tx) => {
      txStores.set(tx, store);
      return txStorage.run(store, () =>
        fn({ crud: tableCrud(tx, events, emitOptions), tx, afterCommit: schedule })
      );
    });
    await flushAfterCommit(callbacks, db, events);
    return result;
  };

  return options.actor !== undefined ? runWithActor(options.actor, execute) : execute();
}
