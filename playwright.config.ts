import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/setup.mjs',
  outputDir: 'test-results/m1-browser',
  workers: 1,
  reporter: 'list',
  use: {
    offline: true, viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1,
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium', channel: process.env.CV_BROWSER || 'chrome' } }],
});
