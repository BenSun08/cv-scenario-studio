import { expect } from '@playwright/test';
import { button, click, demoUrl, settle, test } from './demo';

test('registered Side and Top show the current doors, including after switching three-door bodies', async ({ page }, info) => {
  await page.goto(demoUrl);
  const scene = page.locator('.scene canvas[data-ready]');
  await expect(scene).toBeVisible();
  await click(page, '2 门');
  for (const view of ['侧视 Side', '俯视 Top']) {
    await click(page, view);
    const canvas = page.locator('.raster canvas');
    await expect(canvas).toBeVisible();
    expect(await canvas.evaluate((el: HTMLCanvasElement) => el.width)).toBe(1560);
    await expect(page.locator('.raster .pin')).toHaveText(['1 门', '2 门 · 开', '3 门']);
    await canvas.click();
    await expect(button(page, '2 门')).toHaveAttribute('aria-pressed', 'true');
    await page.screenshot({ path: info.outputPath(view.split(' ')[1] + '.png') });
  }
  await click(page, '两节三门');
  const raster = page.locator('.raster canvas');
  await expect(raster).toHaveAttribute('width', '2280');
  await expect(page.locator('.raster .pin')).toHaveText(['1 门', '2 门', '3 门']);
  await click(page, '3 门');
  await click(page, '3D 视图');
  await expect(scene).toBeVisible();
  await settle(page);
  await expect(page.locator('.scene .pin:visible')).toHaveText(['1 门', '2 门', '3 门 · 开']);
  await click(page, '3 门特写');
  await expect(page.locator('.scene .pin:visible')).toHaveText(['3 门 · 开']);
  await click(page, '单节两门');
  await expect(button(page, '全车')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.scene .pin:visible')).toHaveText(['1 门', '2 门']);
});

test('actual context loss retains an active request, log, audio and the outstanding 1500 ms timeout', async ({ page }, info) => {
  // Hold only the semantic timeout, leaving the renderer, RAF and actual media pipeline running.
  await page.addInitScript(() => {
    const original = window.setTimeout.bind(window);
    const held: (() => void)[] = [];
    const plays: HTMLMediaElement[] = [];
    const start = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { plays.push(this); return start.call(this); };
    window.setTimeout = ((fn: TimerHandler, ms: number, ...args: unknown[]) => {
      if (ms === 1500 && typeof fn === 'function') {
        held.push(() => fn(...args));
        return 100000 + held.length;
      }
      return original(fn, ms, ...args);
    }) as typeof window.setTimeout;
    Object.assign(window, {
      probe: () => [held.length, plays.length, plays[0]?.paused],
      fire: () => held[0]!(),
    });
  });
  await page.goto(demoUrl);
  const scene = page.locator('.scene canvas[data-ready]');
  await expect(scene).toBeVisible();
  await click(page, '两节四门');
  await click(page, 'Order C');
  await click(page, '4 门');
  await click(page, '轮椅 / Wheelchair');
  await click(page, '轮椅 / Wheelchair 上车');
  await expect(page.locator('.requests')).toContainText('ACTIVE');
  const probe = () => page.evaluate(() => (window as Window & { probe?: () => unknown }).probe!());
  await expect.poll(probe).toEqual([1, 1, false]);
  const before = await page.locator('ol li').allTextContents();
  expect(before.length).toBeGreaterThanOrEqual(8);
  await click(page, '2 门特写');
  await click(page, '侧视 Side');
  await click(page, '俯视 Top');
  await click(page, '3D 视图');
  await scene.evaluate((c: HTMLCanvasElement) => c.getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
  await expect(button(page, '3D 视图')).toBeDisabled();
  await expect(page.locator('.raster canvas')).toBeVisible();
  await expect(page.locator('.raster .pin').last()).toHaveText('4 门 · 开');
  await expect(button(page, 'Order C')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.requests')).toContainText('ACTIVE');
  await expect(page.locator('.requests')).toContainText('轮椅上车');
  expect(await page.locator('ol li').allTextContents()).toEqual(before);
  expect(await probe()).toEqual([1, 1, false]);
  await page.screenshot({ path: info.outputPath('context-loss.png') });
  await page.evaluate(() => (window as Window & { fire?: () => void }).fire!());
  await expect(page.locator('ol')).toContainText('蜂鸣器计时结束');
  expect(await probe()).toEqual([1, 1, true]);
  await click(page, '2 门');
  await expect(page.locator('.raster .pin').nth(1)).toHaveText('2 门 · 开');
  await expect(page.locator('.requests')).toContainText('ACTIVE');
});

test('loss of WebGL availability between probing and creating the actual canvas still yields a usable view', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, options?: unknown) {
      if (kind === 'webgl2' && this.isConnected) return null;
      return Reflect.apply(original, this, [kind, options]);
    } as typeof original;
  });
  await page.goto(demoUrl);
  await expect(button(page, '3D 视图')).toBeDisabled();
  await click(page, '2 门');
  await expect(page.locator('.raster .pin').nth(1)).toHaveText('2 门 · 开');
});
