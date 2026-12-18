import { defineStore } from 'pinia';
import { v2 } from '@lyvely/web';
import { useTimeSeriesPlan } from '@lyvely/time-series/web';
import { JOURNALS_MODULE_ID, JournalType, type JournalModel } from '../shared';
import type { journalsModule } from '../server';

export const useJournalsClient = () => v2().module<typeof journalsModule>(JOURNALS_MODULE_ID);

/** The journals of the active workspace by interval, with their values. */
export const useJournalCalendarPlanStore = defineStore('journal-calendar-plan', () =>
  useTimeSeriesPlan<JournalModel>({
    type: JournalType.type,
    moduleId: JOURNALS_MODULE_ID,
    client: useJournalsClient(),
  })
);
