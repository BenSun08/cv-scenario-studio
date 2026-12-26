import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '../tests/browser',
  outputDir: '../test-results/studio',
  reporter: 'list',
  workers: 1,
  use: {
    channel: process.env.CV_BROWSER ?? 'chrome', offline: true,
    viewport: { width: 1366, height: 768 }, screenshot: 'only-on-failure',
  },
});
