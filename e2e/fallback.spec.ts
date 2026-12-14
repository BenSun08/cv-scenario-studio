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

test('cold single-column fallback has a painted body and separated labels for all layouts', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(demoUrl);
  await expect(button(page, '3D 视图')).toBeDisabled();
  for (const [layout, count] of [['单节两门', 2], ['单节三门', 3], ['两节三门', 3], ['两节四门', 4]] as const) {
    await click(page, layout);
    for (let i = 1; i <= count; i++) await click(page, i + ' 门');
    for (const name of ['侧视 Side', '俯视 Top']) {
      await click(page, name);
      const canvas = page.locator('.raster canvas');
      const bounds = await canvas.boundingBox();
      expect(bounds?.width, name + ' ' + layout).toBeGreaterThan(245);
      expect(bounds?.height).toBeGreaterThan(50);
      const pixels = await canvas.screenshot({ path: info.outputPath(layout + '-' + name.split(' ')[1] + '.png') });
      const painted = await page.evaluate(async png => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]));
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const body = ctx.getImageData(0, 0, image.width, image.height).data;
        return body.filter((v, i) => i % 4 === 0 && v > 150).length;
      }, pixels.toString('base64'));
      expect(painted).toBeGreaterThan(500);
      const labels = await page.locator('.raster .pin').evaluateAll(els => els.map(e => e.getBoundingClientRect().toJSON()));
      expect(labels).toHaveLength(count);
      for (let i = 1; i < count; i++) expect(labels[i].left).toBeGreaterThan(labels[i - 1].right);
    }
  }
});
