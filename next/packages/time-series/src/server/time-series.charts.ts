import { findContent } from '@lyvely/core/server';
import { canSee, roleOfLevel, UserStrategy } from '@lyvely/core/shared';
import { isDailyRange } from '@lyvely/analytics/shared';
import { toChartValues, type ChartSeriesLoader } from '@lyvely/analytics/server';
import type { TimeSeriesConfig } from '../shared';
import { sumDataPoints } from './time-series.service';

/**
 * A chart series of the values of one content of `type`, set by the series' `cid`: shared values, or the viewer's
 * own for per-user content. Timers are summed in minutes; text and selections have no values to chart.
 */
export function timeSeriesChartLoader(type: string): ChartSeriesLoader {
  return async (series, { db, workspace, role, user, range, from, to }) => {
    const row = series.cid ? await findContent(db, workspace.id, series.cid, type) : undefined;
    if (!row || !canSee(role, roleOfLevel(row.visibility))) {
      throw new Error('Content of series not found');
    }
    const perUser = (row.config as TimeSeriesConfig).userStrategy === UserStrategy.PerUser;
    const values =
      perUser && !user
        ? {}
        : toChartValues(
            await sumDataPoints(db, {
              cid: row.id,
              uid: perUser ? user!.id : null,
              from,
              to,
              daily: isDailyRange(range),
            })
          );
    return [
      {
        sid: series.id,
        name: series.name,
        chartType: series.chartType,
        color: series.color,
        values,
      },
    ];
  };
}
