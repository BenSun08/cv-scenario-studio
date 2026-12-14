import { expect, type Page, type TestInfo } from '@playwright/test';
import { click, settle } from './demo';

// The intrinsic canvas can be valid while its CSS box has collapsed.
// Measure the visible bitmap, then check the actual rendered pixels and labels.
export async function checkRasters(page: Page, info: TestInfo) {
  const width = page.viewportSize()!.width;
  for (const [layout, count] of [['单节两门', 2], ['单节三门', 3], ['两节三门', 3], ['两节四门', 4]] as const) {
    await click(page, layout);
    for (let i = 1; i <= count; i++) await click(page, i + ' 门');
    for (const name of ['侧视 Side', '俯视 Top']) {
      await click(page, name);
      await settle(page);
      const id = width + '-' + layout + '-' + name.split(' ')[1];
      const stage = page.locator('.stage');
      const frame = (await stage.boundingBox())!;
      const canvas = page.locator('.raster canvas');
      const bounds = (await canvas.boundingBox())!;
      await stage.screenshot({ path: info.outputPath(id + '-stage.png') });
      expect(bounds.width, id).toBeGreaterThan(Math.min(520, frame.width * .82));
      expect(bounds.height, id).toBeGreaterThan(50);
      const pixels = await canvas.screenshot({ path: info.outputPath(id + '.png') });
      const painted = await page.evaluate(async png => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))]));
        const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const body = ctx.getImageData(0, 0, image.width, image.height).data;
        return body.filter((v, i) => i % 4 === 0 && v > 150).length;
      }, pixels.toString('base64'));
      expect(painted, id).toBeGreaterThan(500);
      const labels = await page.locator('.raster .pin').evaluateAll(els => els.map(e => e.getBoundingClientRect().toJSON()));
      const tools = (await page.locator('.tools').boundingBox())!;
      const footer = (await page.locator('.stage-bottom p').boundingBox())!;
      expect(labels, id).toHaveLength(count);
      for (const [i, label] of labels.entries()) {
        expect(label.left, id).toBeGreaterThan(i ? labels[i - 1].right : frame.x);
        expect(label.right, id).toBeLessThan(frame.x + frame.width);
        expect(label.top, id).toBeGreaterThan(tools.y + tools.height);
        expect(label.bottom, id).toBeLessThan(footer.y);
      }
    }
  }
}
