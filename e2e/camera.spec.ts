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

test('each installed door has a working closed and open close-up on its own layout', async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  for (const [layout, count] of [['单节两门', 2], ['单节三门', 3], ['两节三门', 3], ['两节四门', 4]] as const) {
    await click(page, layout);
    await expect(page.locator('.camera button[aria-label$="门特写"]')).toHaveCount(count);
    for (let number = 1; number <= count; number++) {
      const door = number + ' 门';
      await click(page, door + '特写');
      const label = page.locator('.scene .pin:visible');
      await expect(label).toHaveText([door]);
      const focus = page.locator('.scene canvas');
      // React can update the pin before the demand-driven canvas has drawn.
      // Scene writes data-ready after every successful render, even if the
      // attribute was already true. Observe that write before each toggle.
      async function toggle(open: boolean) {
        const draw = await focus.evaluateHandle((canvas, expected) => {
          const state = { complete: false };
          const observer = new MutationObserver(() => {
            const pin = canvas.closest('.scene')?.querySelector('.pin:not([hidden])');
            if (pin?.getAttribute('data-open') === String(expected)) state.complete = true;
          });
          observer.observe(canvas, { attributes: true, attributeFilter: ['data-ready'] });
          return { state, observer };
        }, open);
        try {
          await click(page, door);
          await expect(label).toHaveText([door + (open ? ' · 开' : '')]);
          await expect(button(page, door)).toHaveAttribute('aria-pressed', String(open));
          await expect.poll(() => draw.evaluate(d => d.state.complete),
            { message: layout + ' ' + door + ' render after toggle' }).toBe(true);
        } finally {
          await draw.evaluate(d => d.observer.disconnect());
          await draw.dispose();
        }
      }

      // The toolbar overlays the canvas. Keep the pointer and transition
      // state identical before each of the three independent captures.
      async function capture(path?: string) {
        await page.mouse.move(0, 0);
        await page.locator('.stage').evaluate(async stage => {
          await document.fonts.ready;
          await Promise.allSettled(stage.getAnimations({ subtree: true }).map(a => a.finished));
        });
        await settle(page);
        return focus.screenshot({ animations: 'disabled', path });
      }

      const before = await capture();
      await toggle(true);
      const after = await capture(info.outputPath('focus-' + layout + '-' + number + '.png'));
      // A canvas screenshot also includes the overlaid door number. Inspect
      // the actual doorway well below that label and above the camera controls.
      const changed = await page.evaluate(async images => {
        const sample = async (data: string) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), c => c.charCodeAt(0))]));
          const w = image.width, h = image.height;
          const ctx = new OffscreenCanvas(w, h).getContext('2d')!;
          ctx.drawImage(image, 0, 0);
          image.close();
          return ctx.getImageData(w * .44, h * .36, w * .12, h * .35).data;
        };
        const [closed, open] = await Promise.all([sample(images.closed), sample(images.open)]);
        let changes = 0;
        for (let i = 0; i < closed.length; i += 4) {
          const delta = (channel: number) => Math.abs(closed[i + channel]! - open[i + channel]!);
          if (delta(0) + delta(1) + delta(2) > 30) changes++;
        }
        return changes * 4 / closed.length;
      }, { closed: before.toString('base64'), open: after.toString('base64') });
      expect(changed, layout + ' ' + door + ' aperture').toBeGreaterThan(.1);
      await toggle(false);
      const restored = await capture();
      expect(before.equals(restored), layout + ' ' + door + ' exact closed image after redraw').toBe(true);
    }
    await click(page, '全车');
  }
});
