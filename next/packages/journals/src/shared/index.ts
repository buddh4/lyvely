import { z } from 'zod';
import {
  defineContentType,
  defineFeature,
  definePermission,
  type ModelOf,
} from '@lyvely/core/shared';
import {
  normalizeTimeSeriesConfig,
  TimeSeriesSettingsShape,
  type TimeSeriesConfig,
} from '@lyvely/time-series/shared';

export const JOURNALS_MODULE_ID = 'journals';

/** Chart series type of the values of one journal, see `@lyvely/analytics`. */
export const JOURNAL_VALUE_SERIES = 'journal-value';

export const JournalsFeature = defineFeature({
  id: 'journals',
  moduleId: JOURNALS_MODULE_ID,
  type: 'workspace',
  title: 'journals.features.journals.name',
  description: 'journals.features.journals.description',
  enabledByDefault: true,
});

export const CreateJournalPermission = definePermission({
  id: 'journals.create',
  moduleId: JOURNALS_MODULE_ID,
  type: 'workspace',
  name: 'journals.permissions.journal.create.name',
  default: 'member',
  min: 'admin',
  max: 'member',
});

export type JournalConfig = TimeSeriesConfig;

const JournalInput = z.object({
  title: z.string().trim().min(1).max(250),
  text: z.string().trim().max(2500).optional(),
  ...TimeSeriesSettingsShape,
});

const toParts = ({ title, text, ...settings }: z.output<typeof JournalInput>) => ({
  title,
  text: text ?? null,
  config: normalizeTimeSeriesConfig(settings),
});

export const JournalType = defineContentType({
  type: 'journal',
  config: z.custom<JournalConfig>(),
  state: z.object({}),
  create: JournalInput,
  update: JournalInput,
  permissions: { create: CreateJournalPermission },
  feature: JournalsFeature,
  build: (input) => ({ ...toParts(input), state: {} }),
  applyUpdate: (_current, input) => toParts(input),
});

export type JournalModel = ModelOf<typeof JournalType>;
