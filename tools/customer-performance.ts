import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { browserSample, resources } from './profile-browser';
import { report, sample, type Sample } from './measurement';

const channel = process.env.CV_BROWSER ?? 'chrome';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const paint = (page: Page) => page.evaluate(() => new Promise<void>(resolve =>
  requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
type Save = (name: string, data: unknown) => void;
type Reading = Awaited<ReturnType<typeof resources>>;
type Cycle = { frames: number; fps: number; gap: number; response: number; duration: number };

async function load(browser: Browser, path: string, issue: () => void) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', issue);
  page.on('request', r => { if (r.url() !== pathToFileURL(path).href && !r.url().startsWith('data:')) issue(); });
  await page.goto(pathToFileURL(path).href);
  const target = page.locator('[data-scene=S01]');
  await target.waitFor();
  assert.ok(await target.isEnabled());
  await page.locator('.bus-stage[data-view="3d"] canvas').waitFor();
  await paint(page);
  return page;
}

async function environment(browser: Browser, page: Page) {
  const gpu = await page.evaluate(() => {
    const gl = document.querySelector('canvas')?.getContext('webgl2');
    const debug = gl?.getExtension('WEBGL_debug_renderer_info');
    return gl && debug ? String(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : null;
  });
  return { channel, version: browser.version(), gpu, viewport: page.viewportSize() };
}

async function latency(browser: Browser, page: Page, control: string, target: string) {
  let ms = 0;
  const result = await browserSample(browser, async () => {
    ms = await page.locator(control).evaluate((node, selector) => new Promise<number>((done, reject) => {
      const start = performance.now();
      (node as HTMLButtonElement).click();
      const check = () => {
        const e = document.querySelector(selector);
        if (e && e.getBoundingClientRect().height) requestAnimationFrame(() => done(performance.now() - start));
        else if (performance.now() - start > 5000) reject(new Error('No visible response'));
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    }), target);
  }, 15000);
  return result.ok ? { ok: true as const, ms } : result;
}

async function motion(page: Page): Promise<Cycle> {
  return page.evaluate(() => new Promise<Cycle>((done, reject) => {
    // Compare the second physical door across orders, regardless of its business ID.
    const gate = document.querySelectorAll<HTMLButtonElement>('.gate-area')[1]!;
    const start = performance.now();
    let last = start, gap = 0, frames = 0, response = 0, closing = false, previous = 0;
    function observe() {
      const now = performance.now();
      const value = Number(gate.dataset.position);
      if (!Number.isFinite(value) || value < 0 || value > 1 || now - start > 10000)
        return reject(new Error('Incomplete motion'));
      if (value !== previous) {
        if (closing ? value > previous : value < previous) return reject(new Error('Wrong direction'));
        if (!frames) response = now - start;
        gap = Math.max(gap, now - last);
        last = now;
        previous = value;
        frames++;
        if (!closing && value === 1) {
          closing = true;
          gate.click();
        } else if (closing && value === 0) {
          const duration = now - start;
          return done({ frames, fps: frames * 1000 / duration, gap, response, duration });
        }
      }
      requestAnimationFrame(observe);
    }
    gate.click();
    requestAnimationFrame(observe);
  }));
}

export async function measureCustomer(path: string, save: Save, smoke: boolean) {
  let issues = 0;
  const issue = () => { issues++; };
  const cold: Sample[] = [];
  for (let i = 0; i < (smoke ? 1 : 5); i++) {
    let browser: Browser | undefined;
    const before = issues;
    try {
      cold.push(await sample(async signal => {
        browser = await chromium.launch({ channel, timeout: 20000 });
        signal.addEventListener('abort', () => { void browser?.close(); }, { once: true });
        await load(browser, path, issue);
        assert.equal(issues, before);
      }, 40000));
    } finally { await browser?.close(); }
    save('start-' + (i + 1), cold[i]);
  }
  const browser = await chromium.launch({ channel });
  try {
    const page = await load(browser, path, issue);
    const env = await environment(browser, page);
    const play: Sample[] = [], language: Sample[] = [], view: Sample[] = [];
    const memory: Reading[] = [];
    const count = smoke ? 1 : 20;
    await page.locator('[data-scene=S01]').click();
    for (let i = 0; i < count; i++) {
      play.push(await latency(browser, page, '.passenger-key', '.driver-lamp[data-lit=true]'));
      await button(page, 'Clear requests').click();
      await page.locator('.driver-lamp[data-lit=false]').waitFor();
      language.push(await latency(browser, page, '.language [lang=zh-CN]', 'html[lang=zh-CN] .mode'));
      await button(page, 'EN').click();
      view.push(await latency(browser, page, '.view-tools .segments button:nth-child(' + (i % 2 ? 3 : 2) + ')',
        '.bus-stage[data-view=' + (i % 2 ? 'top' : 'side') + '] svg.cv-plane'));
      memory.push(await resources(browser));
    }
    const operations = [report('startup', cold, 'cold'), report('play', play),
      report('language', language), report('view', view)];
    save('interactions', { env, operations, memory, issues });
    const frames = [];
    for (const [label, key] of [['3D', '3d'], ['Side', 'side'], ['Top', 'top']] as const) {
      await button(page, label).click();
      await page.locator('.bus-stage[data-view="' + key + '"] ' + (key === '3d' ? 'canvas' : 'svg.cv-plane')).waitFor();
      await paint(page);
      const cycles: Cycle[] = [], times: Sample[] = [];
      for (let i = 0; i < count; i++) {
        const result = await browserSample(browser, async () => { cycles.push(await motion(page)); }, 14000);
        times.push(result);
        if (!result.ok) break;
      }
      const data = { view: key, cycles, motion: report('frame', times), memory: await resources(browser) };
      save('motion-' + key, data);
      frames.push(data);
      if (times.some(v => !v.ok)) break;
    }
    await button(page, 'Activity log').click();
    for (const event of ['opening', 'opened', 'closing', 'closed']) {
      if (await page.locator('[data-event=' + event + ']').count() !== count * 3) issue();
    }
    const complete = [...operations, ...frames.map(f => f.motion)].every(r =>
      r.summary.state === (smoke ? 'incomplete' : 'measured')) && !issues && frames.length === 3;
    const result = { env, operations, memory, frames, issues, complete, smoke };
    save('results', result);
    assert.ok(complete, 'Measurement incomplete');
    return result;
  } finally { await browser.close(); }
}

export async function stabilityCustomer(path: string, save: Save, smoke: boolean) {
  let issues = 0;
  const browser = await chromium.launch({ channel });
  try {
    const page = await load(browser, path, () => { issues++; });
    const env = await environment(browser, page);
    await button(page, 'Loop').click();
    const start = performance.now();
    await button(page, 'Play demo').click();
    const rounds: { round: number; elapsed: number; intervalMs: number }[] = [];
    const memory: (Reading & { round: number; elapsed: number })[] = [];
    let warm = 0;
    let previous = start;
    // The shared-light route finishes with D2 opening. Compare every
    // sample at the same point after it reaches full travel, before rewind.
    for (let round = 1; round <= 1000; round++) {
      await page.waitForFunction(expected => {
        const t = document.querySelector<HTMLElement>('.transport')!;
        const n = Number(t.dataset.round);
        if (n > expected || !['running', 'interval'].includes(t.dataset.status!)) throw new Error('Unexpected stop');
        return n === expected && t.dataset.status === 'interval' &&
          document.querySelector('.gate-area[data-id=D2]')?.getAttribute('data-state') === 'open';
      }, round, { timeout: 25000 });
      const now = performance.now();
      const elapsed = now - start;
      const result = await page.evaluate(() => ({
        matched: document.querySelectorAll('.step[data-result=pass]').length,
        active: document.querySelectorAll('.request-item').length,
        sounding: document.querySelector('.buzzer')?.getAttribute('data-lit'),
        paused: document.querySelector('audio')!.paused,
        count: Number(document.querySelector<HTMLElement>('.transport')!.dataset.completed),
      }));
      assert.deepEqual(result, { matched: 4, active: 0, sounding: 'false', paused: true, count: round });
      assert.equal(issues, 0);
      rounds.push({ round, elapsed, intervalMs: now - previous });
      previous = now;
      if (!warm && elapsed >= (smoke ? 0 : 60000)) warm = elapsed;
      if (warm && elapsed - warm >= memory.length * (smoke ? 500 : 600000)) {
        await button(page, 'EN').click();
        await button(page, '3D').click();
        await paint(page);
        assert.equal(await page.locator('.bus-stage[data-view="3d"] canvas').count(), 1);
        assert.equal(await page.locator('.transport[data-status=interval]').count(), 1);
        memory.push({ round, elapsed, ...await resources(browser) });
        save('point-' + memory.length, { env, warm, rounds, memory, issues });
        if (memory.length === (smoke ? 2 : 13)) break;
      }
      // Change the locale and camera between rounds without pausing time.
      if (round % 6 === 1) {
        await button(page, '中文').click();
        await page.locator('.view-tools .segments button').nth(1).click();
      } else if (round % 6 === 3) {
        await page.locator('.view-tools .segments button').nth(2).click();
      } else if (round % 6 === 5) {
        await button(page, 'EN').click();
        await button(page, '3D').click();
      }
    }
    assert.equal(memory.length, smoke ? 2 : 13);
    const median = (points: typeof memory) => points.every(p => p.rssBytes !== null)
      ? points.map(p => p.rssBytes!).sort((a, b) => a - b)[1] : null;
    const trend = smoke ? null : { firstThree: median(memory.slice(0, 3)), lastThree: median(memory.slice(-3)) };
    await button(page, 'EN').click();
    await button(page, 'Reset demo').click();
    assert.equal(await page.locator('.transport').count(), 0);
    assert.equal(await page.locator('.gate-area[data-state=closed]').count(), 4);
    assert.equal(issues, 0);
    const result = { env, warm, rounds, memory, trend, issues, smoke };
    save('stability', result);
    return result;
  } finally { await browser.close(); }
}
