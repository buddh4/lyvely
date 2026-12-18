import { ORPCError } from '@orpc/server';
import {
  and,
  getTableColumns,
  getTableName,
  inArray,
  isNull,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import type { EntityDNF, FilterValue, LiveEntities, LiveEntityName, LiveModel } from '@/shared';
import type { Db } from '../db/database';
import type { LyvelyPlatform } from '../platform/platform';
import type { SessionUser } from '../rpc/context';

/** Who is watching. Fixed for a sync session: the client reconnects when its authentication changes. */
export interface LiveViewer {
  db: Db;
  platform: LyvelyPlatform;
  user: SessionUser | null;
  authSessionId?: string;
}

/**
 * The values of a row that decide who may see it: `id` and the entity's `accessColumns`, keyed by row property.
 * Sent by the notification trigger or read from the loaded row.
 */
export type LiveAccessValues = Readonly<Record<string, unknown>>;

/** A row change from the database. `deleted` is set on soft-deleted rows. */
export interface LiveChange {
  table: string;
  operation: 'INSERT' | 'UPDATE' | 'DELETE';
  previous: (LiveAccessValues & { deleted?: boolean }) | null;
  current: (LiveAccessValues & { deleted?: boolean }) | null;
  /** Database names of the columns an UPDATE changed; `null` for other operations. */
  changed: readonly string[] | null;
}

/**
 * A view on the rows of an entity, e.g. the content of one workspace. It decides what a viewer may see, so a
 * filter only ever narrows it.
 */
export interface LiveScope<TRow, TModel, TParams, TAccess> {
  params: z.ZodType<TParams>;
  /** What the viewer may see; `null` if the scope doesn't exist for them. Throw an `ORPCError` for other failures. */
  authorize(viewer: LiveViewer, params: TParams): Promise<TAccess | null>;
  /** The scope as SQL, for snapshots. */
  where(params: TParams, access: TAccess, viewer: LiveViewer): SQL;
  /**
   * The same condition, evaluated on the access values of a row. It also runs on the values before a change, which
   * only exist in the notification, so it may read nothing else.
   */
  matches(values: LiveAccessValues, params: TParams, access: TAccess, viewer: LiveViewer): boolean;
  /** Indexes subscriptions by the entity's `partitionField`, so a change is only matched against its partition. */
  partition?(params: TParams, viewer: LiveViewer): string;
  /**
   * Changes, usually of other tables, that may change `authorize`'s result. When `when` returns true, the
   * subscription is authorized again and receives a new snapshot.
   */
  revalidate?: {
    tables: readonly string[];
    when(change: LiveChange, params: TParams, viewer: LiveViewer): boolean;
  };
  /** The model as this viewer sees it. Defaults to the entity's `toModel`. */
  toModel?(row: TRow, access: TAccess, viewer: LiveViewer): TModel;
}

/**
 * A table whose rows clients can watch. The table needs a notification trigger that sends `id` and every access
 * column, keyed by row property:
 *
 * ```sql
 * CREATE TRIGGER note_change AFTER INSERT OR UPDATE OR DELETE ON notes
 * FOR EACH ROW EXECUTE FUNCTION notify_entity_change('lyvely_entities', '{"id":"id","authorId":"author_id"}', 'deleted_at');
 * ```
 */
export interface LiveEntityDefinition<TRow extends { id: string } = any, TModel = any> {
  /** Name clients subscribe to; the table's name in the database. */
  name: string;
  table: PgTable;
  /** Row properties the scopes' `matches` read besides `id`. */
  accessColumns?: readonly (keyof TRow & string)[];
  /** `id` or one of `accessColumns`; see `LiveScope.partition`. */
  partitionField?: keyof TRow & string;
  /**
   * Row properties clients may not filter by, e.g. secrets. Filters may use every other uuid, text, integer or
   * boolean column.
   */
  privateColumns?: readonly (keyof TRow & string)[];
  /** Rows with a value in this column are treated as deleted. */
  deletedAt?: AnyPgColumn;
  scopes: Record<string, LiveScope<TRow, TModel, any, any>>;
  /** The model clients receive. Required unless every scope has its own `toModel`. */
  toModel?(row: TRow, viewer: LiveViewer): TModel;
}

/** The scopes `LiveEntities` declares for an entity, with their params. */
export type LiveScopes<TName extends LiveEntityName, TRow, TModel> = {
  [S in keyof LiveEntities[TName]['scopes']]: LiveScope<
    TRow,
    TModel,
    LiveEntities[TName]['scopes'][S],
    any
  >;
};

export type ToModel<TRow, TModel> =
  ((row: TRow, viewer: LiveViewer) => TModel) | readonly (keyof TRow & keyof TModel & string)[];

/** Normalizes a `toModel` function or property-pick array into a mapper function. */
function resolveToModel<TRow extends Record<string, unknown>, TModel>(
  toModel: ToModel<TRow, TModel>
): (row: TRow, viewer: LiveViewer) => TModel {
  if (typeof toModel === 'function') return toModel;
  return (row) => {
    const model: Record<string, unknown> = {};
    for (const key of toModel) {
      model[key] = row[key];
    }
    return model as TModel;
  };
}

export type LiveEntityTable = PgTable & { $inferSelect: { id: string } };

export type DefaultLiveEntityName<TTable extends LiveEntityTable> =
  TTable['_']['name'] extends LiveEntityName ? TTable['_']['name'] : LiveEntityName;

export interface LiveEntityOptions<
  TTable extends LiveEntityTable,
  TName extends LiveEntityName = DefaultLiveEntityName<TTable>,
> extends Omit<
  LiveEntityDefinition<TTable['$inferSelect'], LiveModel<TName>>,
  'name' | 'table' | 'scopes' | 'toModel'
> {
  /** Defaults to the Drizzle table's SQL name (`getTableName(table)`). */
  name?: TName;
  table: TTable;
  scopes: LiveScopes<TName, TTable['$inferSelect'], LiveModel<TName>>;
  toModel?: ToModel<TTable['$inferSelect'], LiveModel<TName>>;
}

/**
 * Defines a live entity declared in `LiveEntities`. Rows are typed by the table; the model and the scopes with
 * their params by the declaration.
 */
export function defineLiveEntity<
  TTable extends LiveEntityTable,
  TName extends LiveEntityName = DefaultLiveEntityName<TTable>,
>(
  options: LiveEntityOptions<TTable, TName>
): LiveEntityDefinition<TTable['$inferSelect'], LiveModel<TName>> {
  const { name, toModel, ...rest } = options;
  return {
    ...rest,
    name: name ?? getTableName(options.table),
    ...(toModel ? { toModel: resolveToModel(toModel) } : {}),
  };
}

/**
 * Defines a scope with inferred params and access types. A `toModel` of the scope has to annotate its row, which
 * is `any` otherwise; `defineLiveEntity` checks the model it returns.
 */
export function defineLiveScope<TRow = any, TModel = any, TParams = any, TAccess = any>(
  scope: LiveScope<TRow, TModel, TParams, TAccess>
) {
  return scope;
}

/** Precomputed lookups of an entity definition. */
export class LiveEntity {
  readonly id: AnyPgColumn;
  private readonly deletedProperty?: string;
  private readonly accessProperties: readonly string[];
  /** Row property of each column by its database name, to read `LiveChange.changed`. */
  private readonly propertiesByName = new Map<string, string>();
  /** Filterable row properties with their column and value schema. */
  private readonly filterable = new Map<string, { column: AnyPgColumn; schema: z.ZodType }>();

  constructor(readonly definition: LiveEntityDefinition) {
    const columns = Object.entries(getTableColumns(definition.table)) as [string, AnyPgColumn][];
    const id = columns.find(([property]) => property === 'id');
    if (!id) throw new Error(`Live entity "${definition.name}" needs an id column`);
    this.id = id[1];
    if (definition.deletedAt) {
      this.deletedProperty = columns.find(([, column]) => column === definition.deletedAt)?.[0];
    }
    for (const [name, scope] of Object.entries(definition.scopes)) {
      if (!scope.toModel && !definition.toModel) {
        throw new Error(`Live scope "${definition.name}.${name}" needs a toModel`);
      }
    }
    const properties = new Set(columns.map(([property]) => property));
    for (const property of [
      ...(definition.accessColumns ?? []),
      ...(definition.privateColumns ?? []),
    ]) {
      if (!properties.has(property)) {
        throw new Error(
          `"${property}" of live entity "${definition.name}" is not a column of its table`
        );
      }
    }
    this.accessProperties = [...new Set(['id', ...(definition.accessColumns ?? [])])];
    if (definition.partitionField && !this.accessProperties.includes(definition.partitionField)) {
      throw new Error(
        `Partition field of live entity "${definition.name}" must be id or an access column`
      );
    }
    for (const [property, column] of columns) {
      this.propertiesByName.set(column.name, property);
      const schema = definition.privateColumns?.includes(property)
        ? undefined
        : valueSchema(column);
      if (schema) {
        this.filterable.set(property, { column, schema });
      }
    }
  }

  get name() {
    return this.definition.name;
  }

  accessValuesOf(row: Record<string, unknown>): LiveAccessValues {
    return Object.fromEntries(
      this.accessProperties.map((property) => [property, row[property] ?? null])
    );
  }

  /** Throws if the trigger's payload lacks an access value, i.e. its column mapping doesn't match `accessColumns`. */
  assertAccessValues(change: LiveChange) {
    for (const values of [change.previous, change.current]) {
      if (!values) continue;
      for (const property of this.accessProperties) {
        if (!(property in values)) {
          throw new Error(
            `Notification of live entity "${this.name}" lacks "${property}"; update its trigger`
          );
        }
      }
    }
  }

  /** Row properties an UPDATE changed; `undefined` for other operations. */
  changedProperties(change: LiveChange): Set<string> | undefined {
    if (!change.changed) return undefined;
    return new Set(change.changed.map((name) => this.propertiesByName.get(name) ?? name));
  }

  isDeleted(row: Record<string, unknown>): boolean {
    return this.deletedProperty !== undefined && row[this.deletedProperty] != null;
  }

  /** Validates a client filter against the filterable columns; throws `BAD_REQUEST`. */
  parseFilter(filter: EntityDNF): EntityDNF {
    return filter.map<EntityDNF[number]>((clause) =>
      Object.fromEntries(
        Object.entries(clause).map(([field, value]) => {
          const schema = this.filterable.get(field)?.schema;
          if (!schema) {
            throw new ORPCError('BAD_REQUEST', { message: `Unsupported filter field: ${field}` });
          }
          const values = Array.isArray(value) ? value : [value];
          const parsed = values.map((item) => {
            if (item === null) return null;
            const result = schema.safeParse(item);
            if (!result.success) {
              throw new ORPCError('BAD_REQUEST', {
                message: `Invalid value for filter field ${field}`,
              });
            }
            return result.data;
          });
          return [field, Array.isArray(value) ? parsed : parsed[0]] as [
            string,
            FilterValue | FilterValue[],
          ];
        })
      )
    );
  }

  /** The filter as SQL. Columns come from the definition only; values stay parameters. */
  whereDNF(filter: EntityDNF): SQL {
    const clauses = filter.map(
      (clause) =>
        and(
          ...Object.entries(clause).map(([field, value]) => {
            const { column } = this.filterable.get(field)!;
            const values: readonly unknown[] = Array.isArray(value) ? value : [value];
            const nonNull = values.filter((item) => item !== null);
            return (
              or(
                values.includes(null) ? isNull(column) : undefined,
                nonNull.length ? inArray(column, nonNull) : undefined
              ) ?? sql`false`
            );
          })
        ) ?? sql`true`
    );
    return or(...clauses) ?? sql`false`;
  }

  notDeleted(): SQL | undefined {
    return this.definition.deletedAt ? isNull(this.definition.deletedAt) : undefined;
  }
}

/** Values as the database returns them, so in-memory matching agrees with SQL; `undefined` if not filterable. */
function valueSchema(column: AnyPgColumn): z.ZodType | undefined {
  switch (column.columnType) {
    case 'PgUUID':
      return z.uuid().transform((value) => value.toLowerCase());
    case 'PgText':
    case 'PgVarchar':
      return z.string().max(200);
    case 'PgSmallInt':
    case 'PgInteger':
      return z.number().int();
    case 'PgBoolean':
      return z.boolean();
    default:
      return undefined;
  }
}
