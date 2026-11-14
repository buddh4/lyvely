import type { IModule } from '@lyvely/web';
import { calendarPlanModule } from '@lyvely/calendar-plan/web';

export * from './time-series.composable';
export { default as TimeSeriesNumberInput } from './components/TimeSeriesNumberInput.vue';
export { default as TimeSeriesTimerInput } from './components/TimeSeriesTimerInput.vue';
export { default as TimeSeriesSelectionInput } from './components/TimeSeriesSelectionInput.vue';
export { default as TimeSeriesTextInput } from './components/TimeSeriesTextInput.vue';
export { default as TimeSeriesValueInput } from './components/TimeSeriesValueInput.vue';
export { default as TimeSeriesCalendarPlan } from './components/TimeSeriesCalendarPlan.vue';
export { default as TimeSeriesDetailsValue } from './components/TimeSeriesDetailsValue.vue';
export { default as NumberDataPointConfigForm } from './components/NumberDataPointConfigForm.vue';
export { default as SelectionDataPointConfigForm } from './components/SelectionDataPointConfigForm.vue';

/** Translations of the time series inputs; a dependency of the modules recording values. */
export const timeSeriesModule = (): IModule => ({
  id: 'time-series',
  dependencies: [calendarPlanModule()],
  i18n: {
    base: (locale: string) => import(`./locales/base.${locale}.json`),
  },
});
