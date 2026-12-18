import { and, eq, getTableName, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn, PgInsertValue, PgTable, PgUpdateSetSource } from 'drizzle-orm/pg-core';
import type { Db } from './database';
import {
  defineEvent,
  type EmitOptions,
  type EventBus,
  type EventDefinition,
} from '../platform/events';

export type TableEventAction = 'created' | 'updated' | 'deleted';

export interface TableEventPayload<TTable extends PgTable> {
  db: Db;
  row: TTable['$inferSelect'];
}

export type IdTable = PgTable & { id: AnyPgColumn };

export interface CrudWriteOptions extends EmitOptions {
  /** Extra SQL guard combined with the primary `id` or `where` condition via `AND`. */
  where?: SQL;
}

/**
 * Returns the event definition for a table's CRUD action (`table.<tableName>.<action>`).
 * Emitters and listeners both call this with the same Drizzle table — no separate event definition needed.
 */
export function tableEvent<TTable extends PgTable>(
  table: TTable,
  action: TableEventAction
): EventDefinition<TableEventPayload<TTable>> {
  return defineEvent<TableEventPayload<TTable>>(`table.${getTableName(table)}.${action}`);
}

export interface TableCrud {
  insert<TTable extends PgTable>(
    table: TTable,
    values: PgInsertValue<TTable>,
    options?: EmitOptions
  ): Promise<TTable['$inferSelect']>;
  insert<TTable extends PgTable>(
    table: TTable,
    values: PgInsertValue<TTable>[],
    options?: EmitOptions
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
}

export type EventSource = EventBus | { events: EventBus };

function resolveEvents(source: EventSource): EventBus {
  return 'events' in source ? source.events : source;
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
  const events = resolveEvents(source);
  async function emitRows<TTable extends PgTable>(
    table: TTable,
    action: TableEventAction,
    rows: TTable['$inferSelect'][],
    options?: EmitOptions
  ) {
    const event = tableEvent(table, action);
    const emitOptions: EmitOptions = {
      sequential: options?.sequential ?? defaultOptions.sequential,
      throwOnError: options?.throwOnError ?? defaultOptions.throwOnError,
    };
    for (const row of rows) {
      await events.emit(event, { db, row }, emitOptions);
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
    values: PgInsertValue<TTable> | PgInsertValue<TTable>[],
    options?: EmitOptions
  ): Promise<TTable['$inferSelect'] | TTable['$inferSelect'][]> {
    const isBatch = Array.isArray(values);
    const list = isBatch ? values : [values];
    if (list.length === 0) return [];
    const rows = (await db.insert(table).values(list).returning()) as TTable['$inferSelect'][];
    await emitRows(table, 'created', rows, options);
    return isBatch ? rows : rows[0]!;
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
    const rows = (await db
      .update(table)
      .set(values)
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

  return {
    insert: insert as TableCrud['insert'],
    update: update as TableCrud['update'],
    delete: remove as TableCrud['delete'],
  };
}

/**
 * Runs `fn` inside a database transaction with a `TableCrud` bound to `tx`. Defaults to
 * `{ sequential: true, throwOnError: true }` so any failing handler rolls the transaction back.
 */
export function crudTransaction<T>(
  db: Db,
  source: EventSource,
  fn: (tx: Db, crud: TableCrud) => Promise<T>,
  options: EmitOptions = {}
): Promise<T> {
  return db.transaction((tx) =>
    fn(
      tx,
      tableCrud(tx, source, {
        sequential: options.sequential ?? true,
        throwOnError: options.throwOnError ?? true,
      })
    )
  );
}
