import { expect, it } from 'vitest';
import { CalendarInterval } from '@lyvely/dates';
import { CalendarPlan } from './calendar-plan';

it('moves dates by the interval of a plan', () => {
  const date = new Date(2026, 0, 31);
  expect(CalendarPlan.getInstance(CalendarInterval.Daily).increment(date).getDate()).toBe(1);
  expect(CalendarPlan.getInstance(CalendarInterval.Yearly).decrement(date).getFullYear()).toBe(
    2025
  );
  expect(CalendarPlan.getInstance(CalendarInterval.Unscheduled).increment(date)).toBe(date);
});

it('titles unscheduled plans with a translation key', () => {
  expect(CalendarPlan.getInstance(CalendarInterval.Unscheduled).getTitle(new Date(), 'en')).toBe(
    'calendar-plan.interval.recurrent.0'
  );
});
