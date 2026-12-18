import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  globalSetup: './fixtures/build.ts',
  workers: 1,
  use: {
    browserName: 'chromium',
    actionTimeout: 10000,
    locale: 'en-US',
    testIdAttribute: 'data-id',
    trace: 'retain-on-failure',
  },
});
