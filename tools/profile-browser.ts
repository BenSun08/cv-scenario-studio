import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { report, sample, type Sample } from './measurement';
import type { demo } from './profile';

type Input = Awaited<ReturnType<typeof demo>>;
type Export = (key: string, data: Record<string, unknown>) => void;
const channel = process.env.CV_BROWSER ?? 'chrome';
const url = (app: string) => pathToFileURL(resolve('apps', app, 'dist/index.html')).href;
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const click = (page: Page, name: string) => button(page, name).click();
const visible = (page: Page, text: string) => page.getByText(text, { exact: true }).first().waitFor();
const frame = (page: Page) => page.waitForFunction(() => new Promise<boolean>(done =>
  requestAnimationFrame(() => requestAnimationFrame(() => done(true)))), null, { timeout: 5000 });

// With a hung renderer, subsequent measurements on this browser are invalid.
// Closing the isolated browser also rejects any outstanding Playwright calls.
export function browserSample(browser: Browser, action: () => unknown, deadlineMs?: number) {
  return sample(signal => {
    signal.addEventListener('abort', () => { void browser.close().catch(() => {}); }, { once: true });
    return action();
  }, deadlineMs);
}

export async function ready(browser: Browser, app: string, issue: () => void) {
  const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(10000);
  page.on('pageerror', issue);
  page.on('request', request => { if (/^(https?|wss?):/.test(request.url())) issue(); });
  await page.goto(url(app));
  const control = button(page, app === 'studio' ? '减少一秒' : '播放演示');
  await control.waitFor();
  assert.ok(await control.isEnabled());
  await frame(page);
  return page;
}

export async function resources(browser: Browser) {
  const session = await browser.newBrowserCDPSession();
  try {
    const { processInfo } = await session.send('SystemInfo.getProcessInfo');
    const ids = processInfo.map(p => p.id);
    let rssBytes: number | null = null;
    if (process.platform === 'darwin' || process.platform === 'linux') {
      const values = execFileSync('ps', ['-p', ids.join(','), '-o', 'rss='], { encoding: 'utf8' }).trim();
      rssBytes = values.split(/\s+/).reduce((sum, value) => sum + Number(value) * 1024, 0);
    }
    return { processCount: ids.length, cpuSeconds: processInfo.reduce((sum, p) => sum + p.cpuTime, 0), rssBytes };
  } finally { await session.detach(); }
}

async function view(page: Page, label: string, type: string) {
  await click(page, label);
  await page.locator('.cv-vehicle[data-view="' + type + '"] ' + (type === '3d' ? 'canvas' : '.cv-plane')).waitFor();
  await frame(page);
}

// Start the input clock at DOM dispatch. End at the first rendering opportunity
// after the specific visual state appears. No browser launch or locator polling.
async function feedback(browser: Browser, page: Page, name: string, target: string, value: string): Promise<Sample> {
  let observed = 0;
  const result = await browserSample(browser, async () => {
    const elapsed = await button(page, name).evaluate((node, args) => new Promise<number>((done, fail) => {
      const start = performance.now();
      (node as HTMLButtonElement).click();
      function check() {
        const found = Array.from(document.querySelectorAll<HTMLElement>(args.target))
          .some(el => el.getBoundingClientRect().height > 0 && (el instanceof HTMLInputElement ? el.value === args.value : el.innerText.includes(args.value)));
        if (found) requestAnimationFrame(() => done(performance.now() - start));
        else if (performance.now() - start > 3000) fail(new Error('feedback'));
        else requestAnimationFrame(check);
      }
      requestAnimationFrame(check);
    }), { target, value });
    observed = elapsed;
  });
  return result.ok ? { ok: true, ms: observed } : result;
}

class Observations {
  memory: Awaited<ReturnType<typeof resources>>[] = [];
  durations = new Map<string, Sample[]>();

  series(name: string) {
    const values: Sample[] = [];
    this.durations.set(name, values);
    return values;
  }

  results() {
    return { memory: this.memory, operations: Array.from(this.durations, ([key, samples]) => report(key, samples)) };
  }
}

export async function selectReadback(page: Page, file: string) {
  // Repeated locator.setInputFiles retained detached dialogs in the long
  // trial. Keep the real download and input events, but release the node
  // reference after each file selection, before the next RSS observation.
  const selector = 'dialog.delivery[open] input[type=file]';
  await page.locator(selector).waitFor({ state: 'attached' });
  const session = await page.context().newCDPSession(page);
  try {
    const { root } = await session.send('DOM.getDocument', { depth: 0 });
    const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector });
    assert.equal(nodeIds.length, 1);
    await session.send('DOM.setFileInputFiles', { nodeId: nodeIds[0]!, files: [resolve(file)] });
  } finally { await session.detach(); }
}

async function studio(page: Page, input: Input, browser: Browser, obs: Observations) {
  const open = obs.series('open'), edit = obs.series('edit'), change = obs.series('view');
  const save = obs.series('save'), preview = obs.series('preview'), output = obs.series('export');
  for (let i = 0; i < 20; i++) {
    await click(page, '关闭工程');
    await visible(page, '工程已关闭');
    open.push(await browserSample(browser, async () => {
      await page.locator('input[type=file]').setInputFiles('tests/fixtures/m2/demo-v2-5s.cvproj');
      await page.getByRole('group', { name: '车外延时 5 秒', exact: true }).waitFor();
      assert.ok(await button(page, '减少一秒').isEnabled());
      await frame(page);
    }));
    edit.push(await feedback(browser, page, '减少一秒', '#delay', '4'));
    await page.getByRole('group', { name: '车外延时 4 秒' }).waitFor();
    await click(page, '减少一秒');
    await page.getByRole('group', { name: '车外延时 3 秒' }).waitFor();
    change.push(await browserSample(browser, () => view(page, '侧视', 'side')));
    save.push(await browserSample(browser, async () => {
      const download = page.waitForEvent('download');
      await click(page, '保存工程');
      assert.equal(hash(await readFile(await (await download).path())), input.projectHash);
    }));
    const dialog = page.getByRole('dialog', { name: '预览与导出' });
    preview.push(await browserSample(browser, async () => {
      await click(page, '预览与导出');
      await visible(page, '预览已就绪');
      const play = dialog.frameLocator('iframe').getByRole('button', { name: '播放演示' });
      await play.waitFor();
      assert.ok(await play.isEnabled());
      await frame(page);
    }));
    await dialog.getByRole('textbox').fill('M2-REHEARSAL-ONLY');
    await dialog.getByRole('checkbox').check();
    output.push(await browserSample(browser, async () => {
      const download = page.waitForEvent('download');
      await click(page, '导出独立 HTML');
      const file = await (await download).path();
      assert.equal(hash(await readFile(file)), input.htmlHash);
      await selectReadback(page, file);
      await visible(page, '回读一致');
    }));
    await click(page, '关闭预览');
    await dialog.waitFor({ state: 'hidden' });
    obs.memory.push(await resources(browser));
  }
}

async function player(page: Page, browser: Browser, obs: Observations) {
  const play = obs.series('play'), language = obs.series('language'), change = obs.series('view');
  await click(page, '普通乘客下车');
  for (let i = 0; i < 20; i++) {
    play.push(await feedback(browser, page, '按下乘客按钮', '.lights', 'STOP 亮'));
    await click(page, '一键清除效果');
    await visible(page, 'STOP 灭');
    language.push(await feedback(browser, page, 'English', '.mode', 'Explore'));
    await click(page, '中文');
    change.push(await browserSample(browser, () => i % 2 ? view(page, '俯视', 'top') : view(page, '侧视', 'side')));
    obs.memory.push(await resources(browser));
  }
}

async function cycle(page: Page) {
  return page.evaluate(() => new Promise<{ fps: number; gap: number; response: number; duration: number }>((done, fail) => {
    const control = document.querySelector<HTMLButtonElement>('.cv-door[data-door=D2]')!;
    const meter = document.querySelectorAll<HTMLElement>('.door-row .meter div')[1]!;
    const start = performance.now();
    let last = start, gap = 0, frames = 0, response = 0, closing = false, previous = 0;
    const tick = () => {
      const now = performance.now();
      if (now - start > 10000) return fail(new Error('motion timeout'));
      const fraction = parseFloat(meter.style.width);
      if (fraction !== previous) {
        if ((!closing && fraction < previous) || (closing && fraction > previous)) return fail(new Error('direction'));
        if (!response) response = now - start;
        gap = Math.max(gap, now - last);
        last = now;
        previous = fraction;
        frames++;
        if (!closing && fraction === 100) {
          closing = true;
          control.click();
        } else if (closing && fraction === 0) {
          const duration = now - start;
          return done({ fps: frames * 1000 / duration, gap, response, duration });
        }
      }
      requestAnimationFrame(tick);
    };
    control.click();
    requestAnimationFrame(tick);
  }));
}

export async function browserProfile(input: Input, save: Export) {
  for (const app of ['studio', 'player']) {
    let issues = 0;
    const issue = () => { issues++; };
    const cold = [];
    for (let i = 0; i < 5; i++) {
      let process: Browser | undefined;
      try {
        cold.push(await sample(async signal => {
          process = await chromium.launch({ channel });
          if (signal.aborted) { await process.close(); return; }
          await ready(process, app, issue);
        }));
      } finally { await process?.close(); }
    }
    save(app + '-cold', { channel, issues, operations: [report('startup', cold, 'cold')] });
    const browser = await chromium.launch({ channel });
    const obs = new Observations();
    try {
      const page = await ready(browser, app, issue);
      const info = { channel, version: browser.version(), viewport: page.viewportSize() };
      if (app === 'studio') await studio(page, input, browser, obs);
      else await player(page, browser, obs);
      save(app, { ...info, issues, ...obs.results() });
      if (app !== 'player') continue;
      const gpu = await page.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        return gl && ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unavailable';
      });
      for (const [label, type] of [['3D', '3d'], ['侧视', 'side'], ['俯视', 'top']] as const) {
        await view(page, label, type);
        const motion: Awaited<ReturnType<typeof cycle>>[] = [];
        const samples = [];
        for (let i = 0; i < 20; i++) {
          const result = await browserSample(browser, async () => { motion.push(await cycle(page)); }, 11000);
          samples.push(result);
          if (!result.ok) break;
        }
        save('motion-' + type, { ...info, gpu, motion, issues, operations: [report('frame', samples)] });
        if (samples.some(s => !s.ok)) break;
      }
    } catch (err) {
      save(app + '-failure', { channel, issues: issues + 1, ...obs.results(), error: err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'operation' });
      throw err;
    } finally { await browser.close(); }
  }
}
