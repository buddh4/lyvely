import { ContentDeletedEvent, contentCrud, defineModule } from '@lyvely/core/server';
import { calendarPlanProcedures, loadTimingLocale } from '@lyvely/calendar-plan/server';
import {
  deleteDataPoints,
  timeSeriesChartLoader,
  timeSeriesProcedures,
} from '@lyvely/time-series/server';
import { registerChartSeries } from '@lyvely/analytics/server';
import { JOURNALS_MODULE_ID, JournalType, JOURNAL_VALUE_SERIES } from '../shared';

export const journalsModule = defineModule({
  id: JOURNALS_MODULE_ID,
  contentTypes: [JournalType],
  router: {
    ...contentCrud(JournalType),
    ...calendarPlanProcedures(JournalType),
    ...timeSeriesProcedures(JournalType, { moduleId: JOURNALS_MODULE_ID }),
  },
  async setup(platform) {
    await loadTimingLocale();
    registerChartSeries(platform, JOURNAL_VALUE_SERIES, timeSeriesChartLoader(JournalType.type));
    // Content is soft-deleted, so the foreign key cascade doesn't fire; clean up through the event instead.
    platform.events.on(ContentDeletedEvent, async ({ db, model }) => {
      if (model.type === JournalType.type) {
        await deleteDataPoints(db, platform, model.id);
      }
    });
  },
});
