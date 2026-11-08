import { contentCrud, defineModule } from '@lyvely/core/server';
import { calendarPlanProcedures } from '@lyvely/calendar-plan/server';
import { MILESTONES_MODULE_ID, MilestoneType } from '../shared';

export const milestonesModule = defineModule({
  id: MILESTONES_MODULE_ID,
  contentTypes: [MilestoneType],
  router: {
    ...contentCrud(MilestoneType),
    ...calendarPlanProcedures(MilestoneType),
  },
});
