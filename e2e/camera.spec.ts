import { expect } from '@playwright/test';
import { button, click, demoUrl, settle, test } from './demo';

test('whole bus, drag, wheel, accessible camera commands, close-ups and inert vehicle body', async ({ page }, info) => {
  await page.goto(demoUrl);
  const canvas = page.locator('.scene canvas[data-ready]');
  await expect(canvas).toBeVisible();
  await click(page, '两节四门');
  await click(page, '3 门');
  await settle(page);
  const pins = () => page.locator('.scene .pin').evaluateAll(els => els.map(el => [el.style.left, el.style.top]));
  const initial = await pins();
  await page.screenshot({ path: info.outputPath('whole-bus.png') });
  await canvas.click();
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 200);
  await page.mouse.down();
  await page.mouse.move(box.x + 253, box.y + 222, { steps: 4 });
  await page.mouse.up();
  await expect.poll(pins).not.toEqual(initial);
  const rotated = await pins();
  await page.mouse.wheel(0, -120);
  await expect.poll(pins).not.toEqual(rotated);
  for (const label of ['放大', '缩小', '向左旋转', '向右旋转']) {
    const before = await pins();
    await button(page, label).press('Enter');
    await expect.poll(pins).not.toEqual(before);
  }
  await click(page, '恢复镜头');
  await expect.poll(pins).toEqual(initial);
  for (let n = 1; n <= 4; n++) {
    await click(page, n + ' 门特写');
    const visible = page.locator('.scene .pin:visible');
    await expect(visible).toHaveText([n + ' 门' + (n === 3 ? ' · 开' : '')]);
    if (n === 3) {
      await page.screenshot({ path: info.outputPath('door-closeup.png') });
      const focus = await pins();
      await click(page, '3 门');
      await settle(page);
      expect(await pins()).toEqual(focus);
      await click(page, '3 门');
    }
  }
  await click(page, '全车');
  await expect.poll(pins).toEqual(initial);
  await expect(page.locator('.doors button[aria-pressed=true]')).toHaveAccessibleName('3 门');
});

test('a renderer draw exception outside React automatically falls back to Side', async ({ page }) => {
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  await page.evaluate(() => {
    WebGL2RenderingContext.prototype.drawElements = () => { throw new Error('test GPU draw failure'); };
    WebGL2RenderingContext.prototype.drawArrays = () => { throw new Error('test GPU draw failure'); };
  });
  await click(page, '2 门');
  await expect(button(page, '3D 视图')).toBeDisabled();
  await expect(page.locator('.raster .pin').nth(1)).toHaveText('2 门 · 开');
  await click(page, '俯视 Top');
  await click(page, '2 门');
  await expect(page.locator('.raster .pin').nth(1)).toHaveText('2 门');
});
