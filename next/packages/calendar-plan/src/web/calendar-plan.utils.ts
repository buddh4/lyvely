import { CalendarInterval } from '@lyvely/dates';
import { findFirst, type ISelectOptions } from '@lyvely/ui';
import type { IDragEvent } from '@lyvely/web';

/** A move of an entry within or between intervals, by drag and drop or keyboard. */
export interface IMoveEntryEvent {
  cid: string;
  fromInterval: number;
  toInterval: number;
  newIndex: number;
  oldIndex: number;
}

export function getCalendarPlanOptions(mode: 'recurrent' | 'plural' = 'recurrent'): ISelectOptions {
  return [
    { value: `${CalendarInterval.Daily}`, label: `calendar-plan.interval.${mode}.5` },
    { value: `${CalendarInterval.Weekly}`, label: `calendar-plan.interval.${mode}.4` },
    { value: `${CalendarInterval.Monthly}`, label: `calendar-plan.interval.${mode}.3` },
    { value: `${CalendarInterval.Quarterly}`, label: `calendar-plan.interval.${mode}.2` },
    { value: `${CalendarInterval.Yearly}`, label: `calendar-plan.interval.${mode}.1` },
    { value: `${CalendarInterval.Unscheduled}`, label: `calendar-plan.interval.${mode}.0` },
  ];
}

function isMoveEntryEvent(event: IDragEvent | IMoveEntryEvent): event is IMoveEntryEvent {
  return 'cid' in event;
}

export function dragEventToMoveEvent(event: IDragEvent | IMoveEntryEvent): IMoveEntryEvent {
  if (isMoveEntryEvent(event)) return event;
  return {
    cid: findFirst(event.item, '[data-cid]')?.dataset.cid || '',
    fromInterval: parseInt(event.from.dataset.calendarInterval as string),
    toInterval: parseInt(event.to.dataset.calendarInterval as string),
    newIndex: event.newIndex,
    oldIndex: event.oldIndex,
  };
}
