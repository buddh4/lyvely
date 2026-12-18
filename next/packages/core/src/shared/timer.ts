import { z } from 'zod';

/** A tracked period in epoch milliseconds; `to` is missing while it runs. */
export interface TimeSpan {
  from: number;
  to?: number;
}

/** Tracked time as plain data, e.g. per user and task. At most the latest span runs. */
export interface Timer {
  spans: TimeSpan[];
}

export const TimerSchema = z.object({
  spans: z.array(z.object({ from: z.number(), to: z.number().optional() })),
});

/** Sets the tracked time of a timer, in milliseconds. */
export const TimerValueInput = z.object({
  value: z
    .number()
    .int()
    .min(0)
    .max(1000 * 60 * 60 * 24 * 366),
});

export const emptyTimer = (): Timer => ({ spans: [] });

function spanLength(span: TimeSpan, now: number | false) {
  if (span.to !== undefined) return span.to - span.from;
  return now === false ? 0 : now - span.from;
}

export function isTimerStarted(timer: Timer): boolean {
  const latest = timer.spans.at(-1);
  return !!latest && latest.to === undefined;
}

/** Tracked milliseconds; a running span counts until `now`, or not at all if `now` is `false`. */
export function timerTotal(timer: Timer, now: number | false = Date.now()): number {
  return timer.spans.reduce((total, span) => total + spanLength(span, now), 0);
}

export function startTimer(timer: Timer, now = Date.now()): Timer {
  if (isTimerStarted(timer)) return timer;
  return { spans: [...timer.spans, { from: now }] };
}

export function stopTimer(timer: Timer, now = Date.now()): Timer {
  if (!isTimerStarted(timer)) return timer;
  const spans = timer.spans.slice(0, -1);
  return { spans: [...spans, { from: timer.spans.at(-1)!.from, to: now }] };
}

/**
 * Changes the tracked time to `value` milliseconds. More time extends the latest span, less time cuts spans from
 * the end. A running timer keeps running from the new value.
 */
export function setTimerTotal(timer: Timer, value: number, now = Date.now()): Timer {
  if (value <= 0) return { spans: [] };
  const running = isTimerStarted(timer);
  const spans: TimeSpan[] = [];
  let total = 0;

  for (const span of timer.spans) {
    if (total >= value) break;
    const length = spanLength(span, now);
    const to = total + length > value ? span.from + (value - total) : (span.to ?? now);
    spans.push({ from: span.from, to });
    total += to - span.from;
  }

  if (total < value) {
    const latest = spans.pop();
    spans.push(
      latest
        ? { from: latest.from, to: latest.to! + value - total }
        : { from: now - value, to: now }
    );
  }

  // Restarts at the end of the tracked time, so the running span starts from the new value.
  return running ? { spans: [...spans, { from: now }] } : { spans };
}
