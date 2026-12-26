import { chromium, expect, test } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import { browserSample, selectReadback } from '../../tools/profile-browser';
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

test('the measurement driver reads the downloaded file without retaining closed dialogs', async ({ page }, info) => {
  const path = info.outputPath('回读.html');
  await writeFile(path, '<p>synthetic export</p>');
  await page.setContent('<main><input type="file" hidden><output></output></main>');
  const session = await page.context().newCDPSession(page);
  try {
    for (let i = 1; i <= 3; i++) {
      const ref = await page.evaluateHandle(() => {
        const dialog = document.createElement('dialog');
        dialog.setAttribute('aria-label', '预览与导出');
        dialog.className = 'delivery';
        dialog.innerHTML = '<input type="file" hidden>';
        document.body.append(dialog);
        dialog.showModal();
        const input = dialog.querySelector('input')!;
        input.onchange = async () => {
          document.querySelector('output')!.value += await input.files![0]!.text();
          dialog.remove();
        };
        return new WeakRef(dialog);
      });
      try {
        await selectReadback(page, path);
        await expect(page.locator('output')).toHaveText('<p>synthetic export</p>'.repeat(i));
        await expect(page.locator('dialog')).toHaveCount(0);
        // Collect only in this driver test, never during a timing sample.
        await expect.poll(async () => {
          await session.send('HeapProfiler.collectGarbage');
          return ref.evaluate(value => !value.deref());
        }, { timeout: 3000 }).toBe(true);
      } finally { await ref.dispose(); }
    }
  } finally { await session.detach(); }
});
