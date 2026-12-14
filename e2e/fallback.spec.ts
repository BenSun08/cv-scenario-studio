import { checkRasters } from './raster-fit';
import { expect } from '@playwright/test';
import { button, click, demoUrl, test } from './demo';

test.use({ launchOptions: { args: ['--disable-webgl'] } });
test('starts in Side with operable Top and controls', async ({ page }, info) => {
  await page.goto(demoUrl);
  await expect(button(page, '3D 视图')).toBeDisabled();
  await expect(button(page, '侧视 Side')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.stage')).toContainText('3D 不可用');
  await click(page, '两节四门');
  await click(page, '4 门');
  await click(page, '俯视 Top');
  await expect(page.locator('.raster .pin').last()).toHaveText('4 门 · 开');
  await page.screenshot({ path: info.outputPath('fallback-top.png') });
});

for (const [width, height] of [[320, 740], [1024, 768]] as const) {
  test('cold fallback paints both views and separates labels on all layouts at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto(demoUrl);
    await expect(button(page, '3D 视图')).toBeDisabled();
    await checkRasters(page, info);
  });
}
