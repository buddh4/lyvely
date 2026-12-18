import { defineStore, storeToRefs } from 'pinia';
import { computed, ref } from 'vue';
import {
  CalendarInterval,
  everyFullMinute,
  isToday as isTodayUtil,
  toTimingId,
} from '@lyvely/dates';
import { useWorkspaceStore } from '@lyvely/web';
import { CalendarPlan } from '../shared';

/** The date a calendar plan shows, shared by all plans, and whether entries can be dragged. */
export const useCalendarPlanStore = defineStore('calendar-plan', () => {
  const workspaceStore = useWorkspaceStore();
  const now = ref(new Date());
  const date = ref(now.value);
  const dragActive = ref(false);
  const { locale } = storeToRefs(workspaceStore);

  everyFullMinute(() => (now.value = new Date()));

  function getTimingId(interval: CalendarInterval) {
    return toTimingId(date.value, interval, locale.value, workspaceStore.getSetting('calendar'));
  }

  function switchToToday() {
    date.value = now.value;
  }

  function isPresentInterval(interval: CalendarInterval) {
    return toTimingId(new Date(), interval) === getTimingId(interval);
  }

  function getCalendarPlan(plan: CalendarInterval | CalendarPlan) {
    return plan instanceof CalendarPlan ? plan : CalendarPlan.getInstance(plan);
  }

  function getNextDate(plan: CalendarInterval | CalendarPlan) {
    return getCalendarPlan(plan).increment(date.value);
  }

  function getPreviousDate(plan: CalendarInterval | CalendarPlan) {
    return getCalendarPlan(plan).decrement(date.value);
  }

  function decrementTiming(plan: CalendarInterval | CalendarPlan) {
    date.value = getPreviousDate(plan);
  }

  function incrementTiming(plan: CalendarInterval | CalendarPlan) {
    date.value = getNextDate(plan);
  }

  const isInFuture = computed(() => date.value > now.value);
  const isToday = computed(() => isTodayUtil(date.value));

  return {
    date,
    dragActive,
    getTimingId,
    switchToToday,
    decrementTiming,
    incrementTiming,
    getNextDate,
    getPreviousDate,
    isInFuture,
    isToday,
    isPresentInterval,
  };
});
