import { z } from 'zod';
import {
  defineContentType,
  defineFeature,
  definePermission,
  type ModelOf,
} from '@lyvely/core/shared';
import {
  DataPointValueType,
  normalizeTimeSeriesConfig,
  TimeSeriesSettingsShape,
  type DataPointValue,
  type TimeSeriesConfig,
} from '@lyvely/time-series/shared';

export const HABITS_MODULE_ID = 'habits';

/** Chart series type of the values of one habit, see `@lyvely/analytics`. */
export const HABIT_VALUE_SERIES = 'habit-value';

export const HabitsFeature = defineFeature({
  id: 'habits',
  moduleId: HABITS_MODULE_ID,
  type: 'workspace',
  title: 'habits.features.habits.name',
  description: 'habits.features.habits.description',
  enabledByDefault: true,
});

export const CreateHabitPermission = definePermission({
  id: 'habits.create',
  moduleId: HABITS_MODULE_ID,
  type: 'workspace',
  name: 'habits.permissions.habit.create.name',
  default: 'member',
  min: 'admin',
  max: 'member',
});

export interface HabitConfig extends TimeSeriesConfig {
  /** Points per unit of a number value; the maximum for a timer is three times the score. */
  score: number;
}

const HabitInput = z.object({
  title: z.string().trim().min(1).max(250),
  text: z.string().trim().max(2500).optional(),
  score: z.number().int().min(-100).max(100).default(1),
  ...TimeSeriesSettingsShape,
  valueType: z
    .enum([DataPointValueType.Number, DataPointValueType.Timer])
    .default(DataPointValueType.Number),
});

const toParts = ({ title, text, score, ...settings }: z.output<typeof HabitInput>) => ({
  title,
  text: text ?? null,
  config: { ...normalizeTimeSeriesConfig(settings), score } as HabitConfig,
});

export const HabitType = defineContentType({
  type: 'habit',
  config: z.custom<HabitConfig>(),
  state: z.object({}),
  create: HabitInput,
  update: HabitInput,
  permissions: { create: CreateHabitPermission },
  feature: HabitsFeature,
  build: (input) => ({ ...toParts(input), state: {} }),
  applyUpdate: (_current, input) => toParts(input),
});

export type HabitModel = ModelOf<typeof HabitType>;

/**
 * Points for a value: numbers earn the score per unit up to `max`. Timers earn up to the score at `min`, twice
 * the score at `optimal` and three times the score at `max`.
 */
export function getHabitScore(config: HabitConfig, value: DataPointValue | undefined): number {
  if (typeof value === 'number') {
    return (config.max !== undefined ? Math.min(value, config.max) : value) * config.score;
  }
  if (!value || typeof value !== 'object' || !('ms' in value)) return 0;

  const { score } = config;
  const { ms } = value;
  const min = config.min ?? 0;
  const optimal = config.optimal ?? min;
  const max = config.max ?? optimal;
  if (ms < min) return Math.floor(score * (ms / min));
  if (ms === min) return score;
  if (ms < optimal) return Math.floor(score * 2 * (ms / optimal));
  if (ms === optimal) return score * 2;
  if (ms < max) return Math.floor(score * 3 * (ms / max));
  return score * 3;
}
