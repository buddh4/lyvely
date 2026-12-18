import { computed, toRefs } from 'vue';
import { CalendarInterval, isToday as isTodayUtil } from '@lyvely/dates';
import { t, useI18nStore, useWorkspaceStore } from '@lyvely/web';
import { CalendarPlan } from '../shared';
import { useCalendarPlanStore } from './calendar-plan.store';

/** Title and date navigation of a plan section. */
export function useCalendarPlanNavigation(interval: CalendarInterval) {
  const workspaceStore = useWorkspaceStore();
  const calendarPlanStore = useCalendarPlanStore();
  const { date, isToday } = toRefs(calendarPlanStore);
  const calendarPlan = CalendarPlan.getInstance(interval);
  const { locale } = useI18nStore();
  const { switchToToday, getNextDate, getPreviousDate } = calendarPlanStore;

  const isDaily = interval === CalendarInterval.Daily;
  const isUnscheduled = interval === CalendarInterval.Unscheduled;

  function getAccessibleTitle(d: Date) {
    let title = t(
      calendarPlan.getAccessibleTitle(d, locale, workspaceStore.getSetting('calendar'))
    );

    if (isDaily && isTodayUtil(d)) {
      title = t('calendar-plan.today') + ' ' + title;
    }

    return title;
  }

  const title = computed(() =>
    t(calendarPlan.getTitle(date.value, locale, workspaceStore.getSetting('calendar')))
  );

  const accessibleTitle = computed(() => getAccessibleTitle(date.value));
  const showTodayIcon = computed(() => isDaily && !isToday.value);
  const rightCaret = computed(() => (isUnscheduled ? false : '▸'));
  const leftCaret = computed(() => (isUnscheduled ? false : '◂'));
  const nextTitle = computed(() => getAccessibleTitle(getNextDate(calendarPlan)));
  const prevTitle = computed(() => getAccessibleTitle(getPreviousDate(calendarPlan)));
  const label = calendarPlan.getLabel().toLocaleLowerCase();

  function incrementTiming() {
    calendarPlanStore.incrementTiming(interval);
  }

  function decrementTiming() {
    calendarPlanStore.decrementTiming(interval);
  }

  return {
    accessibleTitle,
    switchToToday,
    showTodayIcon,
    rightCaret,
    leftCaret,
    nextTitle,
    prevTitle,
    incrementTiming,
    decrementTiming,
    label,
    title,
    date,
  };
}
