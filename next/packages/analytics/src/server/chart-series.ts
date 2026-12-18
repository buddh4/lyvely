import { sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { Db, LyvelyPlatform, SessionUser, WorkspaceRow } from '@lyvely/core/server';
import type { WorkspaceRole } from '@lyvely/core/shared';
import {
  isDailyRange,
  type ChartBucket,
  type ChartRange,
  type ChartSeriesConfig,
  type ChartSeriesData,
} from '../shared';

/** What a series loader may read: the viewer, their workspace and the chart's buckets. */
export interface ChartSeriesContext {
  db: Db;
  platform: LyvelyPlatform;
  user: SessionUser | null;
  workspace: WorkspaceRow;
  role: WorkspaceRole;
  range: ChartRange;
  buckets: ChartBucket[];
  /** First and last day the buckets cover, `YYYY-MM-DD`. */
  from: string;
  to: string;
}

/**
 * Loads the data of a series config: usually one line or bar, or several, e.g. one per user. Throw to show the
 * series as failed; the other series still load.
 */
export type ChartSeriesLoader = (
  series: ChartSeriesConfig,
  context: ChartSeriesContext
) => Promise<ChartSeriesData[]>;

const loaders = new WeakMap<LyvelyPlatform, Map<string, ChartSeriesLoader>>();

/** Lets a module provide a series type, e.g. habits their values, in its `setup`. */
export function registerChartSeries(
  platform: LyvelyPlatform,
  type: string,
  loader: ChartSeriesLoader
) {
  if (!loaders.has(platform)) loaders.set(platform, new Map());
  loaders.get(platform)!.set(type, loader);
}

/** Loads every series; failed or unknown series come back with an error instead of values. */
export async function loadChartSeries(
  series: ChartSeriesConfig[],
  context: ChartSeriesContext
): Promise<ChartSeriesData[]> {
  const results = await Promise.all(
    series.map(async (config): Promise<ChartSeriesData[]> => {
      const failed = (error: string) => [
        { sid: config.id, name: config.name, chartType: config.chartType, values: {}, error },
      ];
      const loader = loaders.get(context.platform)?.get(config.type);
      if (!loader) return failed('unknown_series');
      try {
        return await loader(config, context);
      } catch (e) {
        context.platform.log.error({ err: e }, `Failed to load chart series ${config.type}`);
        return failed('load_failed');
      }
    })
  );
  return results.flat();
}

/** The bucket of a date column as SQL, `YYYY-MM-DD` or `YYYY-MM` depending on the range. */
export function chartBucket(column: AnyPgColumn, range: ChartRange): SQL<string> {
  // Inlined, so the select and GROUP BY are the same expression; a parameter would differ per occurrence.
  return sql<string>`to_char(${column}, ${sql.raw(isDailyRange(range) ? "'YYYY-MM-DD'" : "'YYYY-MM'")})`;
}

/** Values by bucket from aggregated rows; Postgres returns sums as strings. */
export function toChartValues(
  rows: { bucket: string; value: number | string | null }[]
): Record<ChartBucket, number> {
  return Object.fromEntries(rows.map(({ bucket, value }) => [bucket, Number(value ?? 0)]));
}
