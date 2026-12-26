import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, type Page } from '@playwright/test';
import { browserSample, ready, resources } from './profile-browser';
import { diagnostic, type Sample } from './measurement';
import type { demo } from './profile';

type Input = Awaited<ReturnType<typeof demo>>;
const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const show = (page: Page, text: string) => page.getByText(text, { exact: true }).first().waitFor({ timeout: 15000 });
const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');

async function archive(page: Page, input: Input, original: string) {
  for (const [value, digest] of [['3', input.projectHash], ['5', original]] as const) {
    const edit = page.getByRole('spinbutton', { name: '车外关门延时' });
    await edit.fill(value);
    const save = page.waitForEvent('download');
    await click(page, '保存工程');
    assert.equal(hash(await readFile(await (await save).path())), digest);
    await click(page, '关闭工程');
    await click(page, '重新打开');
    await page.getByRole('group', { name: '车外延时 ' + value + ' 秒' }).waitFor();
    assert.equal(await edit.inputValue(), value);
    if (value === '5') continue;
    await click(page, '预览与导出');
    await show(page, '预览已就绪');
    const dialog = page.getByRole('dialog', { name: '预览与导出' });
    await dialog.getByRole('textbox').fill('M2-REHEARSAL-ONLY');
    await dialog.getByRole('checkbox').check();
    const download = page.waitForEvent('download');
    await click(page, '导出独立 HTML');
    const file = await (await download).path();
    assert.equal(hash(await readFile(file)), input.htmlHash);
    await dialog.locator('input[type=file]').setInputFiles(file);
    await show(page, '回读一致');
    await click(page, '关闭预览');
    await dialog.waitFor({ state: 'hidden' });
  }
}

async function play(page: Page) {
  await click(page, '播放演示');
  await show(page, '1.4 s');
  await click(page, 'English');
  await click(page, 'Side');
  await show(page, 'Actual 5 s');
  await show(page, 'Matches');
  await show(page, '6.4 s');
  await click(page, 'Top');
  await show(page, '9.4 s');
  await click(page, '中文');
  await click(page, '返回自由操作');
  await show(page, '自由操作');
  await click(page, '3D');
  await page.locator('.cv-vehicle[data-view="3d"] canvas').waitFor();
  await show(page, '暂无请求');
}

function trend(values: number[]) {
  const middle = (group: number[]) => group.sort((a, b) => a - b)[1]!;
  const first = middle(values.slice(0, 3));
  const last = middle(values.slice(-3));
  return { first, last, change: last - first, changes: values.slice(1).map((v, i) => v - values[i]!) };
}

// Bounded M2 sampling on persistent, isolated browser processes. Each
// measurement is taken in the same idle phase after a full minute's cycle.
export async function stability(input: Input, save: (key: string, data: unknown) => void, smoke = false) {
  const channel = process.env.CV_BROWSER ?? 'chrome';
  const original = hash(await readFile('tests/fixtures/m2/demo-v2-5s.cvproj'));
  const studio = await chromium.launch({ channel });
  let issues = 0;
  let sequence = 0;
  const issue = () => { issues++; };
  try {
    const player = await chromium.launch({ channel });
    try {
      const editor = await ready(studio, 'studio', issue);
      const customer = await ready(player, 'player', issue);
      type Usage = Awaited<ReturnType<typeof resources>>;
      const times: { sequence: number; edit: Sample; playback: Sample }[] = [];
      const observations: { sequence: number; elapsedMs: number; studio: Usage; player: Usage }[] = [];
      const tick = async () => {
        const edit = await browserSample(studio, () => archive(editor, input, original), 25000);
        const playback = await browserSample(player, () => play(customer), 22000);
        times.push({ sequence, edit, playback });
        save('cycle-' + sequence, { edit, playback, issues });
        assert.ok(edit.ok && playback.ok && !issues, 'Synthetic stability cycle failed');
      };
      const warmup = performance.now();
      await tick();
      if (!smoke) await delay(Math.max(0, warmup + 60000 - performance.now()));
      const start = performance.now();
      const observe = async () => {
        const row = { sequence, elapsedMs: performance.now() - start,
          studio: await resources(studio), player: await resources(player) };
        observations.push(row);
        save('memory-' + sequence, row);
        console.log('Stability', sequence, 'cycles, RSS bytes', row.studio.rssBytes, row.player.rssBytes);
      };
      await observe();
      if (smoke) return;
      for (sequence = 1; sequence <= 60; sequence++) {
        await tick();
        const until = start + sequence * 60000;
        assert.ok(performance.now() <= until, 'Cycle overran the prescribed interval');
        await delay(Math.max(0, until - performance.now()));
        if (sequence % 10 === 0) await observe();
      }
      assert.equal(issues, 0);
      const summarize = (name: 'studio' | 'player') => {
        const values = observations.map(row => row[name].rssBytes);
        return values.every(v => v !== null) ? trend(values) : null;
      };
      save('stability', { channel, version: player.version(), issues, warmup: times[0], cycles: times.slice(1),
        observations, studio: summarize('studio'), player: summarize('player') });
    } finally { await player.close(); }
  } catch (error) {
    save('interruption', diagnostic({ phase: 'play', sequence, code: 'operation' }));
    throw error;
  } finally { await studio.close(); }
}
