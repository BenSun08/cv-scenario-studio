import { expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { button, click, demoUrl, settle, test } from './demo';

const idle = ['OFF', 'OFF', 'NONE', 'NONE'];
const rider = '轮椅 / Wheelchair';
const stroller = '婴儿车 / Stroller';
const normal = '普通乘客 / Normal';

test('opens the actual extracted file offline with no other assets and no server', async ({ page }) => {
  expect(demoUrl).toMatch(/^file:.*\/CV-Scenario-Studio\.html$/);
  expect(fileURLToPath(demoUrl)).toContain('离线演示');
  const digest = createHash('sha256').update(await readFile(fileURLToPath(demoUrl))).digest('hex');
  expect(digest).toBe(process.env.CV_M1_HTML_SHA256);
  await page.goto(demoUrl);
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
  expect(page.url()).toBe(demoUrl);
  expect(await page.evaluate(() => ({
    offline: !navigator.onLine,
    embeddedOnly: performance.getEntriesByType('resource').every(r => r.name.startsWith('data:')),
    root: document.querySelector('#root')!.compareDocumentPosition(document.scripts[0]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    storage: [localStorage.length, sessionStorage.length],
  }))).toEqual({ offline: true, embeddedOnly: true, root: 4, storage: [0, 0] });
});

test('switching, reselection, rapid reactivation and reload never carry hidden state', async ({ page }) => {
  await page.goto(demoUrl);
  const life = page.locator('.lifecycle');
  const values = page.locator('.instruments b');
  const signals = page.locator('tbody td');
  await click(page, '两节四门');
  await click(page, 'Order C');
  await click(page, '4 门');
  await click(page, rider);
  await click(page, rider + ' 上车');
  const before = await page.locator('ol li').allTextContents();
  await click(page, '两节四门');
  expect(await page.locator('ol li').allTextContents()).toEqual(before);
  await click(page, stroller);
  await expect(life).toHaveText('SELECTED');
  await expect(values).toHaveText(idle);
  await expect(button(page, '4 门')).toHaveAttribute('aria-pressed', 'true');
  await expect(signals).toHaveText(['OFF', 'OFF', 'OFF', 'OFF', 'CLOSED', 'CLOSED', 'CLOSED', 'OPEN', ...idle]);
  await click(page, stroller + ' 下车');
  await click(page, '单节两门');
  await expect(button(page, 'Order C')).toHaveAttribute('aria-pressed', 'true');
  await expect(life).toHaveText('READY');
  await expect(page.locator('ol li')).toHaveCount(2);
  await expect(page.locator('ol li').first()).toContainText('artic-4 → solo-2');
  await expect(signals).toHaveText(['OFF', 'OFF', 'OFF', 'OFF', 'CLOSED', 'CLOSED', ...idle]);
  await expect(button(page, '3 门')).toHaveCount(0);
  await expect(button(page, '4 门特写')).toHaveCount(0);
  await click(page, '2 门');
  await click(page, normal);
  await click(page, normal + ' 下车');
  await expect(values).toHaveText(['ON', 'OFF', '普通乘客', 'NONE']);
  await click(page, 'Order C');
  await expect(life).toHaveText('READY');
  await expect(page.locator('ol li')).toHaveCount(2);
  await expect(button(page, '2 门')).toHaveAttribute('aria-pressed', 'false');
  await expect(button(page, '单节两门')).toHaveAttribute('aria-pressed', 'true');
  await click(page, normal);
  for (let i = 0; i < 4; i++) {
    await click(page, normal + ' 下车');
    await click(page, '功能复位 Functional Reset');
  }
  await click(page, normal + ' 下车');
  await expect(page.locator('li[title="REQUEST_ACTIVATED"]')).toHaveCount(5);
  await expect(page.locator('li[title="FUNCTION_RESET"]')).toHaveCount(4);
  await expect(values).toHaveText(['ON', 'OFF', '普通乘客', '普通乘客请求']);
  await expect(page.locator('li[title="BUZZER_TIMEOUT"]')).toHaveCount(1);
  await click(page, 'Order B');
  await expect(life).toHaveText('READY');
  await expect(values).toHaveText(idle);
  await click(page, '静音');
  await click(page, normal);
  await click(page, normal + ' 下车');
  await expect(values).toHaveText(['ON', 'ON', '普通乘客', 'NONE']);
  await page.reload();
  await expect(button(page, 'Order A')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, '单节三门')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.audio-status')).toHaveText('尚未播放');
  await expect(button(page, '静音')).toHaveAttribute('aria-pressed', 'false');
  await expect(life).toHaveText('READY');
  await expect(signals).toHaveText(['OFF', 'OFF', 'OFF', 'OFF', 'CLOSED', 'CLOSED', 'CLOSED', ...idle]);
  await expect(page.locator('ol li')).toHaveCount(1);
});

test('native playback, mute, retry and real timeout preserve a single logical interval', async ({ page }, info) => {
  await page.addInitScript(() => {
    const elements: HTMLMediaElement[] = [];
    const start = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      elements.push(this);
      if (elements.length === 1) return Promise.reject(new DOMException('test only', 'NotAllowedError'));
      return start.call(this);
    };
    Object.assign(window, { playing: () => elements.map(audio => !audio.paused && audio.loop && !audio.muted) });
  });
  const playing = () => page.evaluate(() => (window as Window & { playing?: () => boolean[] }).playing!());
  const status = page.locator('.audio-status');
  await page.goto(demoUrl);
  await click(page, 'Order C');
  await click(page, rider);
  await click(page, rider + ' 上车');
  await expect(status).toContainText('Blocked');
  await click(page, '静音');
  await click(page, '静音');
  await expect(status).toContainText('Available');
  expect(await playing()).toEqual([false, true]);
  await click(page, '静音');
  expect(await playing()).toEqual([false, false]);
  await click(page, '静音');
  await expect.poll(playing).toEqual([false, false, true]);
  await expect(page.locator('.instruments b')).toHaveText(['ON', 'ON', '轮椅', '轮椅请求']);
  await expect(page.locator('li[title="BUZZER_TIMEOUT"]')).toHaveCount(1);
  expect(await playing()).toEqual([false, false, false]);
  const trace = await page.locator('ol li').evaluateAll(nodes => nodes.reverse().map(el => ({
    id: el.querySelector('span')!.textContent, kind: el.getAttribute('title'), at: parseFloat(el.querySelector('time')!.textContent!),
  })));
  expect(trace.map(row => row.kind)).toEqual(['DEMO_INITIALIZED', 'ORDER_SELECTED', 'REQUEST_SELECTED',
    'REQUEST_ACTIVATED', ...Array(4).fill('OUTPUT_CHANGED'), 'BUZZER_TIMEOUT', 'OUTPUT_CHANGED']);
  expect(trace.map(row => row.id)).toEqual(trace.map((_, i) => '#' + String(i + 1).padStart(3, '0')));
  expect(trace.every((row, i) => row.at >= (trace[i - 1]?.at ?? 0))).toBe(true);
  const duration = trace[8]!.at - trace[3]!.at;
  expect(duration).toBeGreaterThanOrEqual(1.49);
  expect(duration).toBeLessThan(2.25);
  await writeFile(info.outputPath('native-media.json'), JSON.stringify({ duration, trace }, null, 2));
  await click(page, '静音');
  await click(page, '静音');
  expect(await playing()).toEqual([false, false, false]);
  await click(page, '2 门');
  await click(page, '2 门');
  await expect.poll(playing).toEqual([false, false, false, true]);
  await click(page, 'Order A');
  expect(await playing()).toEqual([false, false, false, false]);
});

for (const [width, height] of [[1366, 768], [1920, 1080]] as const) {
  test('desktop rehearsal at ' + width + 'x' + height, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto(demoUrl);
    await expect(page.locator('.scene canvas[data-ready]')).toBeVisible();
    const photo = async (title: string, selector?: string) => {
      await settle(page);
      const path = info.outputPath(title + '-' + width + '.png');
      if (selector) await page.locator(selector).screenshot({ path });
      else await page.screenshot({ path, fullPage: true });
    };
    await photo('ready');
    await click(page, '两节四门');
    await click(page, 'Order C');
    await click(page, '4 门');
    await click(page, normal);
    await photo('single', '.requests');
    await click(page, normal + ' 下车');
    await photo('normal');
    await click(page, rider);
    await expect(button(page, rider + ' 上车')).toHaveCSS('border-top-style', 'dashed');
    await expect(button(page, rider + ' 下车')).toHaveCSS('background-color', 'rgb(81, 203, 255)');
    await photo('dual', '.requests');
    await click(page, rider + ' 下车');
    await photo('active');
    await click(page, '2 门');
    await click(page, '2 门特写');
    await photo('open-closeup', '.stage');
    await click(page, '侧视 Side');
    await photo('side-open');
    await click(page, '俯视 Top');
    await photo('top-open');
    await expect(page.locator('.instruments b')).toHaveText(['ON', 'OFF', '轮椅', 'NONE']);
  });
}
