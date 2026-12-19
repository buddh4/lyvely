import { and, between, eq, gte, inArray, isNull, or, sql, sum } from 'drizzle-orm';
import {
  content,
  crudTransaction,
  fail,
  ok,
  type ContentRow,
  type Db,
  type LyvelyPlatform,
  type Result,
  type WorkspaceRow,
} from '@lyvely/core/server';
import { roleLevel, UserStrategy, type WorkspaceRole } from '@lyvely/core/shared';
import { workspaceTimingId, workspaceTimingIds } from '@lyvely/calendar-plan/server';
import {
  prepareDataPointValue,
  type DataPoint,
  type DataPointValue,
  type DataPointValueInput,
  type TimerValue,
  type TimeSeriesConfig,
} from '../shared';
import { dataPoints, type DataPointRow } from './time-series.tables';

export const toDataPoint = (row: DataPointRow): DataPoint => ({
  id: row.id,
  cid: row.cid,
  uid: row.uid,
  tid: row.tid,
  interval: row.interval,
  date: row.date,
  valueType: row.valueType,
  value: row.value,
});

/**
 * The values of a content type's visible content in the periods containing `date`: shared values and the viewer's
 * own. Visitors only get shared values.
 */
export async function listDataPoints(
  db: Db,
  query: {
    workspace: WorkspaceRow;
    role: WorkspaceRole;
    type: string;
    uid: string | null;
    date: string;
  }
): Promise<DataPoint[]> {
  const rows = await db
    .select({ dataPoint: dataPoints })
    .from(dataPoints)
    .innerJoin(content, eq(content.id, dataPoints.cid))
    .where(
      and(
        eq(dataPoints.wid, query.workspace.id),
        inArray(dataPoints.tid, workspaceTimingIds(query.date, query.workspace)),
        query.uid
          ? or(isNull(dataPoints.uid), eq(dataPoints.uid, query.uid))
          : isNull(dataPoints.uid),
        eq(content.type, query.type),
        isNull(content.deletedAt),
        isNull(dataPoints.deletedAt),
        gte(content.visibility, roleLevel(query.role))
      )
    );
  return rows.map(({ dataPoint }) => toDataPoint(dataPoint));
}

/** Who a value belongs to: the user for per-user time series, nobody for shared ones. */
const ownerOf = (config: TimeSeriesConfig, uid: string) =>
  config.userStrategy === UserStrategy.PerUser ? uid : null;

/** The value of content for the period containing `date`, as the user sees it. */
export async function findDataPoint(
  db: Db,
  query: { workspace: WorkspaceRow; content: ContentRow; uid: string; date: string }
): Promise<DataPointRow | undefined> {
  const config = query.content.config as TimeSeriesConfig;
  const owner = ownerOf(config, query.uid);
  const [row] = await db
    .select()
    .from(dataPoints)
    .where(
      and(
        eq(dataPoints.cid, query.content.id),
        eq(dataPoints.tid, workspaceTimingId(query.date, config.interval, query.workspace)),
        owner ? eq(dataPoints.uid, owner) : isNull(dataPoints.uid),
        isNull(dataPoints.deletedAt)
      )
    )
    .limit(1);
  return row;
}

export type DataPointFailure = 'invalid_value' | 'not_found' | 'conflict';

export interface DataPointChange {
  dataPoint: DataPoint;
  /** The value before, `undefined` for a new value. */
  oldValue?: DataPointValue;
  /** The locked content row used for this write, so downstream scoring/publishing stay consistent. */
  content: ContentRow;
}

/**
 * Records a value of content for the period containing `date`. Values change with the config the content has now:
 * a value of another type is replaced.
 */
export async function upsertDataPoint(
  db: Db,
  platform: LyvelyPlatform,
  input: {
    workspace: WorkspaceRow;
    content: ContentRow;
    uid: string;
    date: string;
    value: DataPointValueInput | TimerValue;
  }
): Promise<Result<DataPointChange, DataPointFailure>> {
  const { workspace, content: row, uid, date } = input;
  return crudTransaction(db, platform, async ({ tx, crud }) => {
    // Lock and reload the parent content row so writes and downstream score deltas stay consistent.
    const [freshRow] = await tx
      .select()
      .from(content)
      .where(and(eq(content.id, row.id), isNull(content.deletedAt)))
      .for('update');
    if (!freshRow) return fail('not_found');

    const config = freshRow.config as TimeSeriesConfig;
    if (config.userStrategy !== (row.config as TimeSeriesConfig).userStrategy) {
      return fail('conflict');
    }
    const current = await findDataPoint(tx, { ...input, content: freshRow });
    const oldValue = current?.valueType === config.valueType ? current.value : undefined;
    const value = prepareDataPointValue(config, input.value, oldValue);
    if (value === undefined) return fail('invalid_value');

    const values = {
      valueType: config.valueType,
      interval: config.interval,
      date,
      value,
      deletedAt: null,
    };
    const saved = await crud.upsert(dataPoints, {
      values: {
        wid: workspace.id,
        oid: workspace.oid,
        cid: freshRow.id,
        uid: ownerOf(config, uid),
        tid: workspaceTimingId(date, config.interval, workspace),
        ...values,
      },
      onConflict: { target: [dataPoints.cid, dataPoints.uid, dataPoints.tid], set: values },
    });
    return ok({ dataPoint: toDataPoint(saved), oldValue, content: freshRow });
  });
}

export async function deleteDataPoints(
  db: Db,
  platform: LyvelyPlatform,
  cid: string,
  deletedAt?: Date
): Promise<void> {
  await crudTransaction(db, platform, async ({ crud }) => {
    await crud.softDelete(dataPoints, eq(dataPoints.cid, cid), { deletedAt });
  });
}

/** Numbers as they are, timers in minutes; other value types have no number. */
const numericSql = sql<number>`case ${dataPoints.valueType}
  when 'number' then (${dataPoints.value} #>> '{}')::numeric
  when 'timer' then (${dataPoints.value} ->> 'ms')::numeric / 60000
end`;

/** Sums the numeric values of content per bucket, by day or by month. `uid` selects a per-user series. */
export async function sumDataPoints(
  db: Db,
  query: { cid: string; uid: string | null; from: string; to: string; daily: boolean }
): Promise<{ bucket: string; value: number | string | null }[]> {
  // Inlined, so the select and GROUP BY are the same expression; a parameter would differ per occurrence.
  const bucket = sql<string>`to_char(${dataPoints.date}, ${sql.raw(query.daily ? "'YYYY-MM-DD'" : "'YYYY-MM'")})`;
  return db
    .select({ bucket, value: sum(numericSql) })
    .from(dataPoints)
    .where(
      and(
        eq(dataPoints.cid, query.cid),
        query.uid ? eq(dataPoints.uid, query.uid) : isNull(dataPoints.uid),
        isNull(dataPoints.deletedAt),
        between(dataPoints.date, query.from, query.to)
      )
    )
    .groupBy(bucket);
}
