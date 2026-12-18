import { z } from 'zod';
import {
  contentCrud,
  defineModule,
  publicProcedure,
  requireContent,
  requireFeature,
  requireWorkspace,
  type WorkspaceContext,
} from '@lyvely/core/server';
import { zDate, zId } from '@lyvely/core/shared';
import {
  ANALYTICS_MODULE_ID,
  AnalyticsFeature,
  ChartRange,
  ChartSeriesConfig,
  ChartSeriesTypes,
  ChartType,
  getChartBuckets,
  type ChartConfig,
  type ChartData,
} from '../shared';
import { loadChartSeries, registerChartSeries, type ChartSeriesContext } from './chart-series';
import { sumUserScores, sumWorkspaceScore } from './analytics.service';

export * from './chart-series';
export * from './analytics.service';

const DataInput = { date: zDate, range: ChartRange.default('7D') };

/** The context of a chart's series for `range` ending on `date`, the viewer's today. */
function seriesContext(
  context: WorkspaceContext,
  range: ChartRange,
  date: string
): ChartSeriesContext {
  const buckets = getChartBuckets(range, date);
  const first = buckets[0]!;
  // Monthly buckets start on the first of their month.
  return { ...context, range, buckets, from: first.length === 7 ? `${first}-01` : first, to: date };
}

async function loadChartData(
  context: WorkspaceContext,
  series: ChartSeriesConfig[],
  range: ChartRange,
  date: string
): Promise<ChartData> {
  const seriesCtx = seriesContext(context, range, date);
  return { buckets: seriesCtx.buckets, series: await loadChartSeries(series, seriesCtx) };
}

export const analyticsModule = defineModule({
  id: ANALYTICS_MODULE_ID,
  contentTypes: [ChartType],
  router: {
    ...contentCrud(ChartType),

    /** The data of a chart's series for `range` ending on `date`. */
    data: publicProcedure
      .input(z.object({ wid: zId, cid: zId, ...DataInput }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(AnalyticsFeature))
      .use(requireContent('read', ChartType.type), (input) => input.cid)
      .handler(({ context, input }) =>
        loadChartData(
          context,
          (context.content.config as ChartConfig).series,
          input.range,
          input.date
        )
      ),

    /** The data of a series without a chart, e.g. a habit's values on its details or a series being edited. */
    seriesData: publicProcedure
      .input(z.object({ wid: zId, series: ChartSeriesConfig, ...DataInput }))
      .use(requireWorkspace(), (input) => input.wid)
      .use(requireFeature(AnalyticsFeature))
      .handler(({ context, input }) =>
        loadChartData(context, [input.series], input.range, input.date)
      ),
  },
  setup(platform) {
    registerChartSeries(
      platform,
      ChartSeriesTypes.WorkspaceScore,
      async (series, { db, workspace, range, from, to }) => {
        const values = await sumWorkspaceScore(db, {
          wid: workspace.id,
          range,
          from,
          to,
          tagIds: series.tagIds,
        });
        return [
          {
            sid: series.id,
            name: series.name,
            chartType: series.chartType,
            color: series.color,
            values,
          },
        ];
      }
    );

    registerChartSeries(
      platform,
      ChartSeriesTypes.UserScore,
      async (series, { db, workspace, range, from, to }) => {
        const scores = await sumUserScores(db, {
          wid: workspace.id,
          range,
          from,
          to,
          tagIds: series.tagIds,
          uids: series.uids,
        });
        return scores.map(({ name, values }) => ({
          sid: series.id,
          name,
          chartType: series.chartType,
          values,
        }));
      }
    );
  },
});
