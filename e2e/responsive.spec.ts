import { checkRasters } from './raster-fit';
import { expect } from '@playwright/test';
import { button, click, demoUrl, settle, test } from './demo';

test('breakpoints, long labels, focus and visible controls from 320px to full HD', async ({ page }, info) => {
  test.setTimeout(65_000);
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  await click(page, '两节四门');
  await click(page, 'Order C');
  await click(page, '4 门');
  await click(page, '优先区 / Priority Area');
  await expect(page.locator('.directions button')).toHaveCount(1);
  await click(page, '优先区 / Priority Area 下车');
  await expect(page.locator('.instruments b').last()).toHaveText('优先区请求');
  for (const [width, height] of [[320, 740], [390, 844], [767, 880], [768, 900], [1024, 768],
    [1199, 900], [1200, 800], [1280, 720], [1366, 768], [1536, 864], [1440, 900], [1920, 801], [1920, 1080]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.scrollTo(0, 0));
    await settle(page);
    const box = await page.evaluate(() => {
      const root = document.documentElement;
      const main = document.querySelector('main')!;
      const actions = document.querySelector('.directions')!.getBoundingClientRect();
      const one = document.querySelector('.directions button')!.getBoundingClientRect();
      const clipped = [...document.querySelectorAll<HTMLElement>('header, button, .audio-status, .instruments div, summary, h2')]
        .filter(el => el.offsetWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1))
        .map(el => el.innerText);
      const frame = document.querySelector('.stage')!.getBoundingClientRect();
      // A pin's leader intentionally extends beyond its box. Compare actual
      // boxes to the frame, each other and toolbars instead of scrollHeight.
      const pins = [...document.querySelectorAll<HTMLElement>('.scene .pin')].filter(p => !p.hidden);
      const boxes = pins.map(p => p.getBoundingClientRect());
      const obstacles = [...document.querySelectorAll('.stage button')].map(el => el.getBoundingClientRect());
      for (const [i, r] of boxes.entries()) {
        if (r.left < frame.left || r.right > frame.right || r.top < frame.top || r.bottom > frame.bottom ||
            [...boxes.slice(i + 1), ...obstacles].some(other => r.left < other.right && r.right > other.left &&
              r.top < other.bottom && r.bottom > other.top)) clipped.push('pin ' + i);
      }
      return { pinCount: pins.length, width: root.scrollWidth, height: root.scrollHeight, clipped,
        columns: getComputedStyle(main).gridTemplateColumns.split(' ').length,
        offset: Math.abs((one.left + one.right - actions.left - actions.right) / 2) };
    });
    expect(box.pinCount, String(width)).toBe(4);
    expect(box.width, String(width)).toBe(width);
    expect(box.columns).toBe(width >= 1200 ? 3 : width >= 768 ? 2 : 1);
    expect(box.offset).toBeLessThan(1);
    expect(box.clipped, String(width)).toEqual([]);
    if (width >= 1200) expect(box.height, String(width)).toBe(height);
    await expect(page.locator('.scene .pin').last()).toHaveText('4 门 · 开');
    await page.screenshot({ path: info.outputPath('fit-' + width + 'x' + height + '.png'), fullPage: true });
    await click(page, '俯视 Top');
    await settle(page);
    const labelsFit = await page.locator('.raster').evaluate(raster => {
      const frame = raster.closest('.stage')!.getBoundingClientRect();
      const body = raster.querySelector('canvas')!.getBoundingClientRect();
      if (body.width < frame.width * .65 || body.height < 50) return false;
      let right = frame.left;
      return [...raster.querySelectorAll('.pin')].every(pin => {
        const rect = pin.getBoundingClientRect();
        if (rect.left < right) return false;
        right = rect.right;
        return rect.right <= frame.right && rect.bottom < frame.bottom - 35;
      });
    });
    expect(labelsFit, String(width)).toBe(true);
    await click(page, '3D 视图');
  }
  await button(page, '功能复位 Functional Reset').focus();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator(':focus')).toHaveCSS('outline-style', 'solid');
});

test('a door close-up never puts its open label behind the toolbar', async ({ page }, info) => {
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  await click(page, '两节四门');
  await click(page, '2 门');
  await click(page, '2 门特写');
  for (const [width, height] of [[1200, 800], [1280, 720], [1366, 768], [1920, 1080],
    [320, 740], [390, 844], [560, 780], [767, 880], [768, 900], [1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    await settle(page);
    const pin = page.locator('.scene .pin:visible');
    await expect(pin).toHaveText(['2 门 · 开']);
    const gap = await pin.evaluate(el => el.getBoundingClientRect().top -
      document.querySelector('.tools')!.getBoundingClientRect().bottom);
    expect(gap, 'label clearance at ' + width).toBeGreaterThanOrEqual(3);
    if (width === 320 || width === 1200) await page.locator('.stage').screenshot({ path: info.outputPath('focused-' + width + '.png') });
  }
});

test('narrow whole-bus open markers stay readable when rotating', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  await click(page, '两节四门');
  for (let d = 1; d <= 4; d++) await click(page, d + ' 门');
  for (const turn of ['全车', '向左旋转', '向左旋转', '恢复镜头', '向右旋转']) {
    await click(page, turn);
    await settle(page);
    const boxes = await page.locator('.scene .pin:visible').evaluateAll(els => els.map(el =>
      el.getBoundingClientRect().toJSON()));
    if (turn !== '向左旋转') expect(boxes).toHaveLength(4);
    for (const [i, pin] of boxes.entries()) {
      for (const other of boxes.slice(i + 1)) {
        expect(pin.right <= other.left || pin.left >= other.right || pin.bottom <= other.top || pin.top >= other.bottom,
          'overlap after ' + turn).toBe(true);
      }
    }
  }
});

test('two-column Side and Top stay painted on each layout at both breakpoints', async ({ page }, info) => {
  test.setTimeout(65_000);
  await page.setViewportSize({ width: 768, height: 768 });
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  await checkRasters(page, info);
  await page.setViewportSize({ width: 1199, height: 614 });
  await click(page, '3D 视图');
  await checkRasters(page, info);
});
