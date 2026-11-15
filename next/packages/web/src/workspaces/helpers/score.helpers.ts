/**
 * Levels of the workspace score as `[from, range]`: from 50 points on, a level spans 50 points; from 500 on, 100.
 */
const SCORE_LEVELS = [
  [0, 10],
  [10, 40],
  [50, 50],
  [500, 100],
  [1000, 200],
  [2000, 250],
  [3000, 500],
] as const;

/** Progress within the current level of a score, from 0 to below 1. */
export function getScaledProgress(score: number) {
  if (score <= 0) return 0;
  const [from, range] = [...SCORE_LEVELS].reverse().find(([start]) => score >= start)!;
  return ((score - from) % range) / range;
}
