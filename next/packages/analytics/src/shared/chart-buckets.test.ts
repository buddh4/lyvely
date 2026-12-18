import { describe, expect, it } from 'vitest';
import { getChartBuckets } from './index';

describe('getChartBuckets', () => {
  it('lists the days of a week and a month', () => {
    expect(getChartBuckets('7D', '2026-03-02')).toEqual([
      '2026-02-24',
      '2026-02-25',
      '2026-02-26',
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    const month = getChartBuckets('1M', '2026-03-31');
    expect(month[0]).toBe('2026-03-01');
    expect(month.at(-1)).toBe('2026-03-31');
  });

  it('lists months across years', () => {
    expect(getChartBuckets('6M', '2026-02-10')).toEqual([
      '2025-09',
      '2025-10',
      '2025-11',
      '2025-12',
      '2026-01',
      '2026-02',
    ]);
    expect(getChartBuckets('3Y', '2026-02-10')).toHaveLength(36);
  });
});
