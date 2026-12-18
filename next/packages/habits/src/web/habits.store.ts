import { defineStore } from 'pinia';
import { v2 } from '@lyvely/web';
import { useTimeSeriesPlan } from '@lyvely/time-series/web';
import { HABITS_MODULE_ID, HabitType, type HabitModel } from '../shared';
import type { habitsModule } from '../server';

export const useHabitsClient = () => v2().module<typeof habitsModule>(HABITS_MODULE_ID);

/** The habits of the active workspace by interval, with their values. */
export const useHabitCalendarPlanStore = defineStore('habit-calendar-plan', () =>
  useTimeSeriesPlan<HabitModel>({
    type: HabitType.type,
    moduleId: HABITS_MODULE_ID,
    client: useHabitsClient(),
  })
);
