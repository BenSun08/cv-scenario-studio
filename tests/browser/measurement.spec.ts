import { chromium, expect, test } from '@playwright/test';
import { browserSample } from '../../tools/profile-browser';
import { report } from '../../tools/measurement';

test('a renderer that never settles records a timeout and retires its isolated process', async ({ page }) => {
  const isolated = await chromium.launch({ channel: process.env.CV_BROWSER ?? 'chrome' });
  try {
    const stuck = await isolated.newPage({ offline: true });
    const observation = await browserSample(isolated,
      () => stuck.evaluate(() => new Promise<never>(() => {})), 100);
    expect(observation).toMatchObject({ ok: false, code: 'timeout' });
    expect(report('frame', [observation])).toMatchObject({
      summary: { state: 'failed', count: 1, failures: 1 },
      faults: [{ phase: 'frame', sequence: 1, code: 'timeout' }],
    });
    await expect.poll(() => isolated.isConnected()).toBe(false);
    expect(await page.evaluate(() => document.readyState)).toBe('complete');
  } finally { await isolated.close(); }
});
