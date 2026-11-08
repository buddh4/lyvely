import type { IModule } from '@lyvely/web';
import { CALENDAR_PLAN_MODULE_ID } from '../shared';

export * from './calendar-plan.store';
export * from './calendar-plan.cache';
export * from './calendar-plan.utils';
export * from './calendar-plan.composable';
export * from './calendar-plan-item.composable';
export * from './calendar-plan-item-sort.composable';
export * from './calendar-plan-navigation.composable';
export { default as CalendarPlanner } from './components/CalendarPlanner.vue';
export { default as CalendarPlanSection } from './components/CalendarPlanSection.vue';
export { default as CalendarPlanItem } from './components/CalendarPlanItem.vue';
export { default as CalendarPlanFilterNavigation } from './components/CalendarPlanFilterNavigation.vue';

/** The translations of the plan; a dependency of the modules showing one. */
export const calendarPlanModule = (): IModule => ({
  id: CALENDAR_PLAN_MODULE_ID,
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
});
