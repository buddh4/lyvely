import { z } from 'zod';
import { CalendarInterval } from '@lyvely/dates';
import {
  setTimerTotal,
  timerTotal,
  UserStrategy,
  UserStrategyInput,
  type Timer,
} from '@lyvely/core/shared';
import { CalendarIntervalInput, type CalendarPlanConfig } from '@lyvely/calendar-plan/shared';

export const DataPointValueType = {
  Number: 'number',
  Timer: 'timer',
  Text: 'text',
  Selection: 'selection',
} as const;
export type DataPointValueType = (typeof DataPointValueType)[keyof typeof DataPointValueType];

export const DataPointInputType = {
  Checkbox: 'checkbox',
  Range: 'range',
  Spinner: 'spinner',
  Timer: 'timer',
  Textarea: 'textarea',
  Radio: 'radio',
  Dropdown: 'dropdown',
} as const;
export type DataPointInputType = (typeof DataPointInputType)[keyof typeof DataPointInputType];

/** The input types of each value type; the first one is the default. */
export const INPUT_TYPES: Record<DataPointValueType, readonly DataPointInputType[]> = {
  number: ['checkbox', 'spinner', 'range'],
  timer: ['timer'],
  text: ['textarea'],
  selection: ['checkbox', 'radio', 'dropdown'],
};

/** At most this many checkboxes are shown for a number. */
const MAX_CHECKBOXES = 8;
/** Timer limits below a second are raised to this many milliseconds. */
const TIMER_MIN_LIMIT = 10_000;
/** The option key of a selection's free text value. */
export const SELECTION_OTHER_OPTION = '__other_option__';

/** How values of a time series are entered and checked; part of the content's config. */
export interface TimeSeriesConfig extends CalendarPlanConfig {
  userStrategy: UserStrategy;
  valueType: DataPointValueType;
  inputType: DataPointInputType;
  /** Limits of numbers, and of timers in milliseconds. */
  min?: number;
  max?: number;
  optimal?: number;
  /** Options of a selection. */
  options?: string[];
  /** Whether a selection accepts a free text value besides its options. */
  allowOther?: boolean;
}

/** Cleared number fields send `null`. */
const limit = z.number().int().min(0).max(1_000_000_000).nullish();

/** The settings of a time series as forms send them; see `normalizeTimeSeriesConfig`. */
export const TimeSeriesSettingsShape = {
  interval: CalendarIntervalInput.default(CalendarInterval.Daily),
  userStrategy: UserStrategyInput.default(UserStrategy.Shared),
  valueType: z.enum(DataPointValueType).default(DataPointValueType.Number),
  inputType: z.enum(DataPointInputType).optional(),
  min: limit,
  max: limit,
  optimal: limit,
  options: z.array(z.string().trim().min(1).max(250)).max(50).optional(),
  allowOther: z.boolean().optional(),
};
export type TimeSeriesSettings = z.output<z.ZodObject<typeof TimeSeriesSettingsShape>>;

/** Orders `min <= optimal <= max`, filling in missing values the way v1 did. */
function orderLimits(config: TimeSeriesConfig) {
  if (config.min !== undefined && config.max === undefined) config.max = config.min;
  if (config.min !== undefined && config.max !== undefined && config.min > config.max) {
    config.max = config.min;
  }
  if (config.optimal !== undefined && config.max !== undefined && config.optimal > config.max) {
    config.optimal = config.max;
  }
  if (config.min !== undefined && config.optimal !== undefined && config.min > config.optimal) {
    config.optimal = config.min;
  }
}

/**
 * The config of a time series from form settings: an input type that fits the value type, ordered limits, and only
 * the settings of the value type.
 */
export function normalizeTimeSeriesConfig(settings: TimeSeriesSettings): TimeSeriesConfig {
  const { interval, userStrategy, valueType } = settings;
  const inputTypes = INPUT_TYPES[valueType];
  const inputType =
    settings.inputType && inputTypes.includes(settings.inputType)
      ? settings.inputType
      : inputTypes[0]!;
  const config: TimeSeriesConfig = { interval, userStrategy, valueType, inputType };

  if (valueType === 'number' || valueType === 'timer') {
    const cap = (value?: number) =>
      value !== undefined && valueType === 'number' && inputType === 'checkbox'
        ? Math.min(MAX_CHECKBOXES, value)
        : value;
    const raise = (value?: number) =>
      value !== undefined && valueType === 'timer' && value > 0 && value < 1000
        ? TIMER_MIN_LIMIT
        : value;
    config.min = raise(cap(settings.min ?? undefined));
    config.max = raise(cap(settings.max ?? undefined));
    config.optimal = raise(cap(settings.optimal ?? undefined));
    orderLimits(config);
    if (config.max === undefined && inputType === 'checkbox') config.max = 1;
    if (config.max === undefined && inputType === 'range') config.max = 10;
    for (const key of ['min', 'max', 'optimal'] as const) {
      if (config[key] === undefined) delete config[key];
    }
  }

  if (valueType === 'selection') {
    config.options = [...new Set(settings.options ?? [])];
    config.allowOther = inputType !== 'dropdown' && !!settings.allowOther;
  }

  return config;
}

/** A timer value: the tracked milliseconds, and the timer while it can still change. */
export interface TimerValue {
  ms: number;
  timer: Timer;
}

export interface SelectionValue {
  selection: string[];
  /** The free text value, selected by `SELECTION_OTHER_OPTION`. */
  otherValue?: string;
}

export type DataPointValue = number | string | TimerValue | SelectionValue;

/** What clients send; timers send the milliseconds to set, their spans stay on the server. */
export const DataPointValueInput = z.union([
  z.number(),
  z.string().max(10_000),
  z.object({ ms: z.number().int().min(0) }),
  z.object({
    selection: z.array(z.string().max(250)).max(50),
    otherValue: z.string().max(250).optional(),
  }),
]);
export type DataPointValueInput = z.infer<typeof DataPointValueInput>;

/** A value recorded for a period of a time series' interval; `uid` is set for per-user time series. */
export interface DataPoint<TValue extends DataPointValue = DataPointValue> {
  id: string;
  cid: string;
  uid: string | null;
  /** Timing id of the period, see `toTimingId`. */
  tid: string;
  interval: CalendarInterval;
  /** The day the value was entered for, `YYYY-MM-DD`. */
  date: string;
  valueType: DataPointValueType;
  value: TValue;
}

/**
 * Checks and prepares a value for a time series: clamps numbers and timers to `max` and keeps a timer's spans.
 * Returns `undefined` for values the time series doesn't accept.
 */
export function prepareDataPointValue(
  config: TimeSeriesConfig,
  value: DataPointValueInput | TimerValue,
  oldValue?: DataPointValue
): DataPointValue | undefined {
  const clamp = (n: number) => (config.max !== undefined ? Math.min(n, config.max) : n);

  switch (config.valueType) {
    case 'number':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0
        ? clamp(value)
        : undefined;
    case 'text': {
      const text = typeof value === 'string' ? value.trim() : '';
      return text.length ? text : undefined;
    }
    case 'timer': {
      if (typeof value !== 'object' || !('ms' in value)) return undefined;
      const current = (oldValue as TimerValue | undefined)?.timer ?? { spans: [] };
      // A started or stopped timer comes with its spans; a value from a client sets the tracked time.
      const timer = 'timer' in value ? value.timer : setTimerTotal(current, clamp(value.ms));
      return { ms: clamp(timerTotal(timer)), timer };
    }
    case 'selection': {
      if (typeof value !== 'object' || !('selection' in value)) return undefined;
      const options = config.options ?? [];
      const otherValue = value.otherValue?.trim();
      for (const key of value.selection) {
        const isOther = key === SELECTION_OTHER_OPTION;
        if (isOther ? !config.allowOther || !otherValue : !options.includes(key)) return undefined;
      }
      const single = config.inputType === 'radio' || config.inputType === 'dropdown';
      if (single && value.selection.length > 1) return undefined;
      const selection = [...new Set(value.selection)];
      return selection.includes(SELECTION_OTHER_OPTION) ? { selection, otherValue } : { selection };
    }
  }
}

/** The value as a number for sums and scores: numbers, and timers in milliseconds. */
export function numericValue(value: DataPointValue | undefined): number | undefined {
  if (typeof value === 'number') return value;
  if (value && typeof value === 'object' && 'ms' in value) return value.ms;
  return undefined;
}
