import { describe, expect, it } from 'vitest';
import { CalendarInterval } from '@lyvely/dates';
import { UserStrategy } from '@lyvely/core/shared';
import {
  normalizeTimeSeriesConfig,
  prepareDataPointValue,
  SELECTION_OTHER_OPTION,
  type TimeSeriesSettings,
} from './time-series';

const settings = (overrides: Partial<TimeSeriesSettings>): TimeSeriesSettings => ({
  interval: CalendarInterval.Daily,
  userStrategy: UserStrategy.Shared,
  valueType: 'number',
  ...overrides,
});

describe('normalizeTimeSeriesConfig', () => {
  it('orders limits and caps checkboxes', () => {
    const config = normalizeTimeSeriesConfig(
      settings({ inputType: 'checkbox', min: 12, optimal: 3 })
    );
    expect(config).toMatchObject({ inputType: 'checkbox', min: 8, max: 8, optimal: 8 });
    expect(normalizeTimeSeriesConfig(settings({ inputType: 'range' })).max).toBe(10);
    expect(
      normalizeTimeSeriesConfig(settings({ inputType: 'spinner', min: null, max: null }))
    ).not.toHaveProperty('max');
  });

  it('picks an input type that fits the value type and drops foreign settings', () => {
    const config = normalizeTimeSeriesConfig(
      settings({ valueType: 'text', inputType: 'checkbox', max: 3 })
    );
    expect(config).toEqual({
      interval: CalendarInterval.Daily,
      userStrategy: 0,
      valueType: 'text',
      inputType: 'textarea',
    });
    const dropdown = normalizeTimeSeriesConfig(
      settings({
        valueType: 'selection',
        inputType: 'dropdown',
        allowOther: true,
        options: ['a', 'a', 'b'],
      })
    );
    expect(dropdown).toMatchObject({ options: ['a', 'b'], allowOther: false });
  });
});

describe('prepareDataPointValue', () => {
  it('clamps numbers and rejects other values', () => {
    const config = normalizeTimeSeriesConfig(settings({ inputType: 'spinner', max: 5 }));
    expect(prepareDataPointValue(config, 7)).toBe(5);
    expect(prepareDataPointValue(config, -1)).toBeUndefined();
    expect(prepareDataPointValue(config, 'x')).toBeUndefined();
  });

  it('keeps timer spans when setting the tracked time', () => {
    const config = normalizeTimeSeriesConfig(settings({ valueType: 'timer', max: 60_000 }));
    const old = { ms: 1000, timer: { spans: [{ from: 0, to: 1000 }] } };
    const value = prepareDataPointValue(config, { ms: 90_000 }, old);
    expect(value).toMatchObject({ ms: 60_000 });
  });

  it('checks selections against the options', () => {
    const config = normalizeTimeSeriesConfig(
      settings({
        valueType: 'selection',
        inputType: 'radio',
        options: ['a', 'b'],
        allowOther: true,
      })
    );
    expect(prepareDataPointValue(config, { selection: ['a'] })).toEqual({ selection: ['a'] });
    expect(prepareDataPointValue(config, { selection: ['a', 'b'] })).toBeUndefined();
    expect(prepareDataPointValue(config, { selection: ['c'] })).toBeUndefined();
    expect(
      prepareDataPointValue(config, { selection: [SELECTION_OTHER_OPTION], otherValue: ' x ' })
    ).toEqual({
      selection: [SELECTION_OTHER_OPTION],
      otherValue: 'x',
    });
    expect(prepareDataPointValue(config, { selection: [SELECTION_OTHER_OPTION] })).toBeUndefined();
  });

  it('trims text and rejects empty text', () => {
    const config = normalizeTimeSeriesConfig(settings({ valueType: 'text' }));
    expect(prepareDataPointValue(config, '  hi ')).toBe('hi');
    expect(prepareDataPointValue(config, '  ')).toBeUndefined();
  });
});
