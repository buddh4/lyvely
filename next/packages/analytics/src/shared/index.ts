import { z } from 'zod';
import {
  defineContentType,
  defineFeature,
  definePermission,
  zId,
  type ModelOf,
} from '@lyvely/core/shared';

export const ANALYTICS_MODULE_ID = 'analytics';

export const AnalyticsFeature = defineFeature({
  id: 'analytics',
  moduleId: ANALYTICS_MODULE_ID,
  type: 'workspace',
  title: 'analytics.features.analytics.name',
  description: 'analytics.features.analytics.description',
  enabledByDefault: true,
});

export const CreateChartPermission = definePermission({
  id: 'analytics.create',
  moduleId: ANALYTICS_MODULE_ID,
  type: 'workspace',
  name: 'analytics.permissions.chart.create.name',
  default: 'member',
  min: 'admin',
  max: 'member',
});

/** How far back a chart looks: days for a week or month, months beyond. */
export const ChartRange = z.enum(['7D', '1M', '6M', '1Y', '3Y']);
export type ChartRange = z.infer<typeof ChartRange>;
export const CHART_RANGES = ChartRange.options;

export const ChartSeriesKind = z.enum(['line', 'bar']);

/** Series types registered by core analytics; modules add their own, e.g. `habit-value`. */
export const ChartSeriesTypes = {
  WorkspaceScore: 'workspace-score',
  UserScore: 'user-score',
} as const;

/**
 * A series of a chart. `type` selects who loads its data; the optional settings are read by the series types that
 * use them.
 */
export const ChartSeriesConfig = z.object({
  id: z.string().min(1).max(50),
  type: z.string().min(1).max(100),
  name: z.string().trim().min(1).max(100),
  chartType: ChartSeriesKind.default('line'),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i)
    .optional(),
  /** Only points of content with one of these tags, e.g. for scores. */
  tagIds: z.array(zId).max(20).optional(),
  /** Only these users, e.g. for scores per user; all members if empty. */
  uids: z.array(zId).max(50).optional(),
  /** The content whose values are shown, e.g. a habit. */
  cid: zId.optional(),
});
export type ChartSeriesConfig = z.infer<typeof ChartSeriesConfig>;
/** A series as forms hold it, before defaults apply. */
export type ChartSeriesInput = z.input<typeof ChartSeriesConfig>;

export interface ChartConfig {
  series: ChartSeriesConfig[];
}

const ChartInput = z.object({
  title: z.string().trim().min(1).max(250),
  text: z.string().trim().max(2500).optional(),
  series: z.array(ChartSeriesConfig).max(10).default([]),
});

export const ChartType = defineContentType({
  type: 'chart',
  config: z.custom<ChartConfig>(),
  state: z.object({}),
  create: ChartInput,
  update: ChartInput,
  permissions: { create: CreateChartPermission },
  feature: AnalyticsFeature,
  build: ({ title, text, series }) => ({
    title,
    text: text ?? null,
    config: { series },
    state: {},
  }),
  applyUpdate: (_current, { title, text, series }) => ({
    title,
    text: text ?? null,
    config: { series },
  }),
});

export type ChartModel = ModelOf<typeof ChartType>;

/** A bucket of a chart's x axis: a day `YYYY-MM-DD` or a month `YYYY-MM`. */
export type ChartBucket = string;

/** The data of one line or bar; a series config may produce several, e.g. one per user. */
export interface ChartSeriesData {
  /** The id of the series config. */
  sid: string;
  name: string;
  chartType: 'line' | 'bar';
  color?: string;
  /** Values by bucket; missing buckets are 0. */
  values: Record<ChartBucket, number>;
  /** Set instead of values if loading failed. */
  error?: string;
}

export interface ChartData {
  /** The x axis, oldest first. */
  buckets: ChartBucket[];
  series: ChartSeriesData[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const toDay = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const toMonth = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;

/** Whether a range is bucketed by day; longer ranges by month. */
export const isDailyRange = (range: ChartRange) => range === '7D' || range === '1M';

/** The buckets of a range ending on `date`, a `YYYY-MM-DD` day, oldest first. */
export function getChartBuckets(range: ChartRange, date: string): ChartBucket[] {
  const end = new Date(`${date}T00:00:00Z`);
  const buckets: ChartBucket[] = [];
  if (isDailyRange(range)) {
    const start = new Date(end);
    if (range === '7D') {
      start.setUTCDate(start.getUTCDate() - 6);
    } else {
      // The day after the same day a month ago; a day missing in that month counts as its last day.
      const lastDayOfPreviousMonth = new Date(
        Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)
      ).getUTCDate();
      start.setUTCDate(1);
      start.setUTCMonth(start.getUTCMonth() - 1);
      start.setUTCDate(Math.min(end.getUTCDate(), lastDayOfPreviousMonth) + 1);
    }
    for (const day = start; day <= end; day.setUTCDate(day.getUTCDate() + 1)) {
      buckets.push(toDay(day));
    }
    return buckets;
  }
  const months = { '6M': 6, '1Y': 12, '3Y': 36 }[range];
  for (let i = months - 1; i >= 0; i--) {
    buckets.push(toMonth(new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1))));
  }
  return buckets;
}
