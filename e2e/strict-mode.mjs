// Deliberately separate from extracted-file acceptance. This runs React's dev-only
// effect replay, then checks disposal during page suspension and a real unmount.
import { chromium, expect } from '@playwright/test';
import { createServer } from 'vite';

const server = await createServer({
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'test-only-root-cleanup', enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/main.tsx')) {
        return code + "\nwindow.addEventListener('test-unmount', () => app.unmount());";
      }
    },
  }],
});
let browser;
try {
  await server.listen();
  const url = server.resolvedUrls.local[0];
  browser = await chromium.launch({ channel: process.env.CV_BROWSER || 'chrome' });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', route => {
    if (route.request().url().startsWith(url)) return route.continue();
    errors.push(route.request().url().slice(0, 150));
    return route.abort();
  });
  await page.addInitScript(() => {
    let mounted = 0, played = 0, paused = 0;
    const timers = new Set(), hides = new Set();
    const add = window.addEventListener, remove = window.removeEventListener;
    window.addEventListener = function (type, listener, ...args) {
      if (type === 'pagehide') { mounted++; hides.add(listener); }
      return add.call(this, type, listener, ...args);
    };
    window.removeEventListener = function (type, listener, ...args) {
      if (type === 'pagehide') hides.delete(listener);
      return remove.call(this, type, listener, ...args);
    };
    const schedule = window.setTimeout, cancel = window.clearTimeout;
    window.setTimeout = function (fn, ms, ...args) {
      const id = schedule(fn, ms, ...args);
      if (ms === 1500) timers.add(id);
      return id;
    };
    window.clearTimeout = id => { timers.delete(id); cancel(id); };
    const play = HTMLMediaElement.prototype.play, pause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.play = function () { played++; return play.call(this); };
    HTMLMediaElement.prototype.pause = function () { paused++; return pause.call(this); };
    window.stats = () => [mounted, hides.size, timers.size, played, paused];
  });
  await page.goto(url);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const stats = () => page.evaluate(() => window.stats());
  await expect(page.locator('.scene canvas[data-ready]')).toBeVisible({ timeout: 20_000 });
  expect(await stats()).toEqual([2, 1, 0, 0, 0]);
  for (let i = 1; i <= 2; i++) {
    await click('轮椅 / Wheelchair');
    await click('轮椅 / Wheelchair 上车');
    await expect(page.locator('.audio-status')).toContainText('Available');
    expect(await stats()).toEqual([2, 1, 1, i, i - 1]);
    if (i === 1) {
      await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      expect(await stats()).toEqual([2, 1, 0, 1, 1]);
      await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      await expect(page.locator('.lifecycle')).toHaveText('READY');
    }
  }
  await page.evaluate(() => dispatchEvent(new Event('test-unmount')));
  await expect(page.locator('#root')).toBeEmpty();
  expect(await stats()).toEqual([2, 0, 0, 2, 2]);
  expect(errors).toEqual([]);
  console.log('React dev StrictMode replay, pagehide/pageshow and active unmount passed in', browser.version());
} finally {
  await browser?.close();
  await server.close();
}
