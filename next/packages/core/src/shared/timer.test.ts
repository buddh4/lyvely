import { describe, expect, it } from 'vitest';
import {
  emptyTimer,
  isTimerStarted,
  setTimerTotal,
  startTimer,
  stopTimer,
  timerTotal,
} from './timer';

describe('timer', () => {
  it('tracks started and stopped spans', () => {
    let timer = startTimer(emptyTimer(), 1000);
    expect(isTimerStarted(timer)).toBe(true);
    expect(timerTotal(timer, 4000)).toBe(3000);
    expect(timerTotal(timer, false)).toBe(0);
    timer = stopTimer(timer, 5000);
    expect(isTimerStarted(timer)).toBe(false);
    expect(timerTotal(timer, 9000)).toBe(4000);
    expect(startTimer(startTimer(timer, 6000), 7000).spans).toHaveLength(2);
  });

  it('sets the total of a stopped timer', () => {
    const timer = {
      spans: [
        { from: 0, to: 1000 },
        { from: 2000, to: 4000 },
      ],
    };
    expect(timerTotal(setTimerTotal(timer, 5000, 10_000))).toBe(5000);
    expect(setTimerTotal(timer, 500, 10_000).spans).toEqual([{ from: 0, to: 500 }]);
    expect(timerTotal(setTimerTotal(timer, 1500, 10_000))).toBe(1500);
    expect(setTimerTotal(emptyTimer(), 3000, 10_000).spans).toEqual([{ from: 7000, to: 10_000 }]);
    expect(setTimerTotal(timer, 0).spans).toEqual([]);
  });

  it('keeps a running timer running from the new total', () => {
    const timer = { spans: [{ from: 0, to: 1000 }, { from: 5000 }] };
    const updated = setTimerTotal(timer, 2000, 8000);
    expect(isTimerStarted(updated)).toBe(true);
    expect(timerTotal(updated, 8000)).toBe(2000);
    expect(timerTotal(updated, 9000)).toBe(3000);
  });
});
