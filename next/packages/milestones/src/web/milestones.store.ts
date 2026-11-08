import { defineStore } from 'pinia';
import { v2 } from '@lyvely/web';
import { useCalendarPlan } from '@lyvely/calendar-plan/web';
import { MILESTONES_MODULE_ID, MilestoneType, type MilestoneModel } from '../shared';
import type { milestonesModule } from '../server';

export const useMilestonesClient = () => v2().module<typeof milestonesModule>(MILESTONES_MODULE_ID);

/** The milestones of the active workspace, by interval. */
export const useMilestoneCalendarPlanStore = defineStore('milestone-calendar-plan', () =>
  useCalendarPlan<MilestoneModel>({ type: MilestoneType.type, client: useMilestonesClient() })
);
