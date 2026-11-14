const preset = require('@lyvely/ui/tailwind.preset.cjs');

module.exports = {
  ...preset,
  content: [
    './index.html',
    './src/**/*.{vue,ts}',
    '../../packages/ui/src/**/*.{vue,ts}',
    '../../packages/web/src/**/*.{vue,ts}',
    '../../packages/legal/src/web/**/*.{vue,ts}',
    '../../packages/calendar-plan/src/web/**/*.{vue,ts}',
    '../../packages/milestones/src/web/**/*.{vue,ts}',
    '../../packages/tasks/src/web/**/*.{vue,ts}',
    '../../packages/time-series/src/web/**/*.{vue,ts}',
    '../../packages/habits/src/web/**/*.{vue,ts}',
    '../../packages/journals/src/web/**/*.{vue,ts}',
    '../../packages/analytics/src/web/**/*.{vue,ts}',
  ],
};
