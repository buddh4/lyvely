import { addScore, ContentDeletedEvent, contentCrud, defineModule } from '@lyvely/core/server';
import { calendarPlanProcedures, loadTimingLocale } from '@lyvely/calendar-plan/server';
import {
  deleteDataPoints,
  timeSeriesChartLoader,
  timeSeriesProcedures,
} from '@lyvely/time-series/server';
import { registerChartSeries } from '@lyvely/analytics/server';
import {
  getHabitScore,
  HABITS_MODULE_ID,
  HabitType,
  HABIT_VALUE_SERIES,
  type HabitConfig,
} from '../shared';

export const habitsModule = defineModule({
  id: HABITS_MODULE_ID,
  contentTypes: [HabitType],
  router: {
    ...contentCrud(HabitType),
    ...calendarPlanProcedures(HabitType),
    ...timeSeriesProcedures(HabitType, {
      moduleId: HABITS_MODULE_ID,
      /** Adds the points the new value earns over the old one; less adds negative points. */
      async onChange({ db, platform, workspace, user, content }, { dataPoint, oldValue }) {
        const config = content.config as HabitConfig;
        const points = getHabitScore(config, dataPoint.value) - getHabitScore(config, oldValue);
        if (!points) return;
        await addScore(db, platform, {
          wid: workspace.id,
          oid: workspace.oid,
          uid: user.id,
          cid: content.id,
          points,
          date: dataPoint.date,
        });
      },
    }),
  },
  async setup(platform) {
    await loadTimingLocale();
    registerChartSeries(platform, HABIT_VALUE_SERIES, timeSeriesChartLoader(HabitType.type));
    // Content is soft-deleted, so the foreign key cascade doesn't fire; clean up through the event instead.
    platform.events.on(ContentDeletedEvent, async ({ db, model }) => {
      if (model.type === HabitType.type) {
        await deleteDataPoints(db, platform, model.id);
      }
    });
  },
});
