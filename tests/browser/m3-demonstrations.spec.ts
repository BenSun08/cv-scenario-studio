import { expect, test, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assembleCustomer } from '@cv/project';
import { customerOrder } from '../../tools/customer-orders';

const file = (name = 'index') => pathToFileURL(resolve('apps/player/dist/customer', name + '.html')).href;
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const pick = (p: Page, flow: string) => p.locator('.pick-flow select').selectOption(flow);
const sw = (p: Page, name: string) => p.getByRole('switch', { name, exact: true });
const scene = (p: Page, id: string) => p.locator('[data-scene="' + id + '"]').click();
const key = (p: Page) => p.locator('.passenger-key').first();
const door = (p: Page, n: number) => p.locator('.gate-area[data-id=D' + n + ']');
const step = (p: Page, ms: number) => p.clock.fastForward(ms);
const state = (p: Page, label: string) => expect(p.locator('.transport')).toHaveAttribute('data-status', label);
const events = (p: Page, kind: string) => p.locator('[data-event="' + kind + '"]');

async function load(p: Page, url = file()) {
  const t = new Date('2026-01-01T10:00:00Z');
  await p.clock.install({ time: t });
  await p.clock.pauseAt(new Date(+t + 1000));
  await p.goto(url);
  await expect(p.locator('.bus-stage')).toBeVisible();
}

test('M3 preview leaves free responses intact and guidance follows actual operations and deviations', async ({ page }) => {
  await load(page);
  await scene(page, 'S01');
  await key(page).click();
  await pick(page, 'permission');
  await expect(page.locator('.request-item')).toHaveCount(1);
  await expect(page.locator('.recommend')).toContainText('Two requests');
  await page.locator('.recommend').click();
  await expect(page.locator('.step')).toHaveCount(4);
  await btn(page, 'Start guided demo').click();
  await expect(page.locator('.request-item')).toHaveCount(0);
  await expect(key(page)).toHaveAttribute('data-hint', 'true');
  await expect(page.getByText(/Auto delay/)).toHaveCount(0);
  await sw(page, 'Stroller mode').click();
  await expect(page.locator('.next-action')).toContainText('Off sequence');
  await key(page).click();
  await step(page, 410);
  await expect(key(page)).toHaveAttribute('data-id', 'access');
  await key(page).click();
  await expect(door(page, 1)).toHaveAttribute('data-hint', 'true');
  await expect(sw(page, 'Door 1')).toHaveAttribute('data-hint', 'true');
  await door(page, 1).click();
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'true');
  await sw(page, 'Door 2').click();
  await state(page, 'done');
  await expect(page.locator('.totals')).toContainText('Matched 4');
  await btn(page, 'Exit').click();
  await expect(page.locator('[data-hint=true]')).toHaveCount(0);
  await btn(page, 'Activity log').click();
  await expect(events(page, 'pressed')).toHaveCount(2);
  await expect(events(page, 'switched')).toHaveCount(1);
  await expect(events(page, 'manual')).toHaveCount(2);
});

test('M3 pause freezes media and clock. Language, enlargement, loop interval and retry never replay presses', async ({ page }) => {
  await load(page);
  await pick(page, 'repeat');
  await expect(btn(page, 'Loop')).toHaveAttribute('aria-pressed', 'false');
  await btn(page, 'Loop').click();
  await btn(page, 'Play demo').click();
  await step(page, 1300);
  await expect(page.locator('.buzzer')).toContainText('Sounding');
  await expect.poll(() => page.locator('audio').evaluate(a => !(a as HTMLMediaElement).paused)).toBe(true);
  await btn(page, 'Pause').click();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
  await btn(page, 'Enlarge indicators').click();
  await btn(page, '中文').click();
  await expect(page.locator('.buzzer')).toContainText('已暂停');
  await step(page, 10000);
  await page.keyboard.press('Escape');
  await expect(page.locator('.progress time')).toHaveText('1.3 s');
  await btn(page, '继续').click();
  await step(page, 200);
  await expect(page.locator('.buzzer')).toContainText('未鸣响');
  await btn(page, 'EN').click();
  await step(page, 500);
  await btn(page, 'Activity log').click();
  await expect(events(page, 'pressed')).toHaveCount(2);
  await expect(events(page, 'ring')).toHaveCount(1);
  await expect(events(page, 'repeat')).toContainText('No new response');
  await step(page, 500);
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'false');
  await state(page, 'running');
  await step(page, 500);
  await state(page, 'interval');
  await expect(page.locator('.totals')).toContainText('Matched 2');
  await step(page, 1799);
  await expect(events(page, 'pressed')).toHaveCount(2);
  await step(page, 17);
  await expect(events(page, 'pressed')).toHaveCount(0);
  await expect(page.locator('.transport')).toContainText('Round 2 · Completed 1');
  await btn(page, 'Preset demonstrations').click();
  await btn(page, 'Loop').click();
  await step(page, 3100);
  await state(page, 'done');
  await expect(page.locator('.transport')).toContainText('Round 2 · Completed 2');
});

test('M3 a request-only timer reset fails silence and is explained in both languages', async ({ page }, info) => {
  const order = customerOrder();
  const group = order.groups.find(g => g.id === 'ordinary')!;
  group.repeat.retime = true;
  group.lights.forEach(l => { l.retime = false; });
  const path = info.outputPath('request-timer.html');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), order));
  await load(page, pathToFileURL(path).href);
  await pick(page, 'repeat');
  await btn(page, 'Play demo').click();
  await step(page, 3000);
  await state(page, 'difference');
  await expect(page.locator('.prediction[data-result=extra]')).toContainText('Actual 1');
  await expect(page.locator('.request-item')).toHaveCount(1);
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'false');
  await btn(page, 'Activity log').click();
  await expect(events(page, 'repeat')).not.toContainText('No new response');
  await expect(events(page, 'retime')).toContainText('Request timer restarted');
  await btn(page, '中文').click();
  await expect(events(page, 'retime')).toContainText('请求重新计时');
});

test('M3 preview distinguishes the observation window from the response and the auto delay', async ({ page }) => {
  await load(page, file('solo-3'));
  await pick(page, 'permission');
  const last = page.locator('.step').last();
  await expect(last).toContainText('Auto delay 1.8 s');
  await expect(last).toContainText('Expected 5 s ± 0.1 s');
  await expect(last).toContainText('Observation window 8.5 s');
  await expect(last).not.toContainText('Actual');
  await btn(page, '中文').click();
  await expect(last).toContainText('预期 5 秒 ± 0.1 秒');
  await expect(last).toContainText('观察时长 8.5 秒');
  await btn(page, '开始引导演示').click();
  await expect(last).toContainText('观察时长 8.5 秒');
  await expect(last).not.toContainText('自动间隔');
  await btn(page, '操作与响应').click();
  await expect(events(page, 'pressed')).toHaveCount(0);
});

test('M3 real 3 s vs 5 s discrepancy survives language, repeated attempts, keep and continue, and log expansion', async ({ page }) => {
  await load(page, file('solo-3'));
  await pick(page, 'permission');
  await btn(page, 'Play demo').click();
  await step(page, 8500);
  await expect(door(page, 2)).toHaveAttribute('data-state', 'open');
  await step(page, 2500);
  await state(page, 'difference');
  const diff = page.locator('.prediction[data-result=early]');
  await expect(diff).toContainText('Expected 5 s ± 0.1 s');
  await expect(diff).toContainText('Actual 3 s');
  await btn(page, '中文').click();
  await expect(diff).toContainText('实际 3 秒');
  await btn(page, '重试本步').click();
  await step(page, 5000);
  await state(page, 'difference');
  await btn(page, '保留差异继续').click();
  await state(page, 'done');
  await expect(page.locator('.totals')).toContainText('相符 3 · 差异 1 · 超时 0');
  await btn(page, '查看差异').click();
  await btn(page, '放大操作与响应').click();
  await expect(events(page, 'pressed')).toHaveCount(3);
  await expect(events(page, 'opening')).toHaveCount(2);
  await expect(page.locator('.requests')).toBeVisible();
  await btn(page, 'EN').click();
  await btn(page, 'View differences').click();
  await expect(page.locator('main')).toHaveAttribute('data-expanded', 'none');
  await expect(page.locator('.step[data-result=difference]')).toBeFocused();
  await expect(diff).toBeInViewport();
  await expect(diff).toContainText('Actual 3 s');
  await btn(page, 'Activity log').click();
  await btn(page, 'Restart').click();
  await expect(events(page, 'pressed')).toHaveCount(0);
});

test('M3 retry keeps earlier attempts selectable in either language without mixing scores or events', async ({ page }) => {
  await load(page, file('solo-3'));
  await pick(page, 'permission');
  await btn(page, 'Play demo').click();
  await step(page, 11000);
  await state(page, 'difference');
  await btn(page, 'Activity log').click();
  const log = page.getByRole('log');
  const timeline = () => log.locator('[data-event]').evaluateAll(items =>
    items.map(el => [el.getAttribute('data-at'), el.getAttribute('data-event'), el.textContent]));
  const original = await timeline();
  expect(original.length).toBeGreaterThan(3);
  const attempts = page.getByRole('combobox', { name: 'View attempt' });
  await expect(attempts).toHaveCount(0);
  for (let n = 2; n <= 3; n++) {
    await btn(page, 'Retry step').click();
    await expect(attempts).toHaveValue(String(n));
    await expect(attempts.locator('option:checked')).toHaveText('Attempt ' + n + ' · Current');
    await expect(events(page, 'pressed')).toHaveCount(2);
    await step(page, 5000);
    await state(page, 'difference');
  }
  await btn(page, 'Keep and continue').click();
  await state(page, 'done');
  await expect(attempts.locator('option')).toHaveCount(3);
  for (const earlier of ['1', '2']) {
    await attempts.selectOption(earlier);
    await expect(attempts.locator('option:checked')).toHaveText('Attempt ' + earlier + ' · Previous');
    expect(await timeline()).toEqual(original);
    await expect(log).toContainText('Expected 5 s ± 0.1 s');
    await expect(log).toContainText('Actual 3 s');
    await expect(log).toContainText('Ended early');
    await expect(page.locator('.totals')).toContainText('Matched 3 · Differences 1 · Timeouts 0');
  }
  await btn(page, '中文').click();
  const translated = page.getByRole('combobox', { name: '查看尝试记录' });
  await expect(translated.locator('option:checked')).toHaveText('第 2 次 · 历史');
  await expect(log).toContainText('实际 3 秒');
  await expect(log).toContainText('提前结束');
  expect((await timeline()).map(e => e.slice(0, 2))).toEqual(original.map(e => e.slice(0, 2)));
  await translated.selectOption('3');
  await expect(log).not.toContainText('提前结束');
  await expect(events(page, 'pressed')).toHaveCount(3);
  await btn(page, '重新开始').click();
  await expect(translated).toHaveCount(0);
  await expect(events(page, 'pressed')).toHaveCount(0);
});

test('M3 internal-only timeout retries then skips with fresh spacing and no catch-up', async ({ page }, info) => {
  const o = customerOrder();
  const flow = o.flows[0]!;
  flow.steps = flow.steps.slice(0, 2);
  flow.steps[0]!.timing = { kind: 'wait', test: { kind: 'door', id: 'D3', phase: 'open' }, stableMs: 0, limitMs: 8000 };
  flow.steps[1]!.timing = { kind: 'delay', ms: 800 };
  const path = info.outputPath('timeout.html');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), o));
  await load(page, pathToFileURL(path).href);
  await btn(page, 'Play demo').click();
  await step(page, 8000);
  await state(page, 'timeout');
  await btn(page, 'Wait again').click();
  await step(page, 8000);
  await state(page, 'timeout');
  await btn(page, '中文').click();
  await step(page, 10000);
  await expect(page.locator('.progress time')).toHaveText('16.0 s');
  await btn(page, '跳过此步').click();
  await btn(page, '操作与响应').click();
  await step(page, 780);
  await expect(events(page, 'pressed')).toHaveCount(0);
  await step(page, 30);
  await expect(events(page, 'pressed')).toHaveAttribute('data-at', '16800');
  await expect(events(page, 'timeout')).toHaveCount(2);
  await expect(page.locator('.activity time').first()).toHaveText('8.00 s');
  await expect(page.locator('.totals')).toContainText('相符 1 · 差异 0 · 超时 1');
});

test('M3 free countdown keeps running when enlarged. Fallback in motion allows protection and power loss', async ({ page }) => {
  await load(page);
  await btn(page, 'Door requests').click();
  await scene(page, 'S06');
  await sw(page, 'Enable passenger door buttons').click();
  await key(page).click();
  await step(page, 3400);
  await expect(page.locator('.response')).toContainText('3.0 s');
  await btn(page, 'Enlarge vehicle').click();
  await step(page, 2000);
  await btn(page, 'Restore layout').click();
  await expect(page.locator('.response')).toContainText('1.0 s');
  await step(page, 1700);
  await expect(door(page, 2)).toHaveAttribute('data-state', 'closing');
  await expect(page.locator('canvas')).toHaveCount(1);
  const lost = await page.locator('canvas').evaluate(el => {
    const ext = (el as HTMLCanvasElement).getContext('webgl2')?.getExtension('WEBGL_lose_context');
    ext?.loseContext();
    return !!ext;
  });
  expect(lost).toBe(true);
  await expect(page.locator('.bus-stage')).toHaveAttribute('data-view', 'side');
  await btn(page, 'Top').click();
  await btn(page, 'Simulate obstruction · Door 2').click();
  await expect(door(page, 2)).toHaveAttribute('data-state', 'opening');
  await sw(page, 'Ignition').click();
  await step(page, 2500);
  await expect(door(page, 2)).toHaveAttribute('data-state', 'stopped');
  await sw(page, 'Ignition').click();
  await expect(page.locator('.bus-stage')).toHaveAttribute('data-view', 'top');
});

test('M3 takeover cancels a scheduled obstruction without losing the closing door or previous log', async ({ page }) => {
  await load(page);
  await pick(page, 'protection');
  await btn(page, 'Play demo').click();
  await step(page, 4400);
  await btn(page, 'Pause').click();
  await btn(page, '中文').click();
  await step(page, 10000);
  await expect(page.locator('.response')).toContainText('2.8 秒');
  await btn(page, 'EN').click();
  await btn(page, 'Resume').click();
  await step(page, 3000);
  await expect(door(page, 2)).toHaveAttribute('data-state', 'closing');
  await btn(page, 'Take manual control').click();
  await step(page, 3010);
  await expect(door(page, 2)).toHaveAttribute('data-state', 'closed');
  await btn(page, 'Activity log').click();
  await expect(events(page, 'sensor')).toHaveCount(0);
  await expect(events(page, 'pressed')).toHaveCount(1);
});

test('M3 a simultaneous difference is visible before a later step, and takeover remains reachable while enlarged', async ({ page }, info) => {
  const order = customerOrder();
  const first = order.flows[0]!.steps[0]!;
  first.checks[0]!.expect = { kind: 'count', target: { id: 'ordinary', event: 'ring' }, count: 0, scope: 'caused', within: 0 };
  first.checks[0]!.name = { en: 'Expect silence', zh: '预期无鸣响' };
  const path = info.outputPath('early.html');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), order));
  await load(page, pathToFileURL(path).href);
  await btn(page, 'Play demo').click();
  await btn(page, 'Enlarge vehicle').click();
  await step(page, 6500);
  await expect(page.locator('header')).toContainText('Response differs');
  await btn(page, 'Restore layout').click();
  await state(page, 'difference');
  await expect(page.locator('.progress time')).toHaveText('1.2 s');
  await expect(page.locator('.prediction[data-result=extra]')).toContainText('Actual 1');
  await btn(page, 'Keep and continue').click();
  await btn(page, 'Enlarge passenger buttons').click();
  await btn(page, 'Take manual control').click();
  await expect(key(page)).toBeEnabled();
  await step(page, 6700);
  await btn(page, 'Restore layout').click();
  await btn(page, 'Activity log').click();
  await expect(events(page, 'pressed')).toHaveCount(1);
});

test('M3 first-step runtime conflict fails visibly and permits a clean reset', async ({ page }, info) => {
  const o = customerOrder();
  o.rules = [
    { id: 'allow-stop', trigger: 'press', scope: ['stop'], priority: 3, mode: 'match', when: { kind: 'power', on: true },
      hit: [{ kind: 'request', id: 'ordinary' }], miss: [] },
    { id: 'deny-stop', trigger: 'press', scope: ['stop'], priority: 3, mode: 'match',
      when: { kind: 'door', id: 'D2', phase: 'closed' }, hit: [{ kind: 'reject', id: 'ordinary' }], miss: [] },
  ];
  o.flows[0]!.steps[0]!.timing = { kind: 'delay', ms: 0 };
  const path = info.outputPath('conflict.html');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), o));
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await load(page, pathToFileURL(path).href);
  await btn(page, 'Play demo').click();
  await expect(page.getByRole('alert')).toContainText('Playback interrupted');
  await expect(sw(page, 'Door 2')).toBeDisabled();
  await btn(page, 'Reset demo').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(sw(page, 'Door 2')).toBeEnabled();
  expect(errors).toEqual([]);
});
