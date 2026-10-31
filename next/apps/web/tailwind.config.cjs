const preset = require('@lyvely-next/ui/tailwind.preset.cjs');

module.exports = {
  ...preset,
  content: [
    './index.html',
    './src/**/*.{vue,ts}',
    '../../packages/ui/src/**/*.{vue,ts}',
    '../../packages/web/src/**/*.{vue,ts}',
  ],
};
