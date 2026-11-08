import { z } from 'zod';
import { CalendarInterval } from '@lyvely/dates';
import type { ContentModel } from '@lyvely/core/shared';

export * from './calendar-plan';

export const CALENDAR_PLAN_MODULE_ID = 'calendar-plan';

/** Config of content types shown in a calendar plan: the interval the entry belongs to. */
export interface CalendarPlanConfig {
  interval: CalendarInterval;
}

export type CalendarPlanEntry<
  TType extends string = string,
  TConfig extends CalendarPlanConfig = CalendarPlanConfig,
  TState = unknown,
> = ContentModel<TType, TConfig, TState>;

export const CalendarIntervalInput = z.enum(CalendarInterval);

/** Moves an entry to an interval, behind `attachToId` or to the top. */
export const CalendarPlanSortInput = z.object({
  interval: CalendarIntervalInput,
  attachToId: z.uuid().optional(),
});

/** The new positions after a sort. */
export interface CalendarPlanSortResult {
  id: string;
  sortOrder: number;
}
