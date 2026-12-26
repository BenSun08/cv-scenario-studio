import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import { sha } from './portable.mjs';
import { verifyDelivery } from './windows-delivery.mjs';

// Only the built-in, synthetic fixture is used. No existing profile, project,
// destination, channel credentials or real workspace is accepted as input.
const base = 'deliverables/internal/rehearsals';
mkdirSync(base, { recursive: true });
const root = mkdtempSync(join(base, 'm2-'));
const files = join(root, 'engineering');
const screenshots = join(root, 'evidence');
const standalone = join(root, 'standalone');
for (const dir of [files, screenshots, standalone]) mkdirSync(dir);
const studio = join(root, 'Studio.html');
copyFileSync('apps/studio/dist/index.html', studio);
copyFileSync('apps/player/dist/index.html', join(root, 'Reference-5s.html'));
copyFileSync('tests/fixtures/m2/demo-v2-5s.cvproj', join(files, 'original-5s.cvproj'));
const saved = join(files, 'changed-3s.cvproj');
const channel = process.env.CV_BROWSER ?? 'chrome';
const browser = await chromium.launch({ channel });
const issues = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true });
  const go = path => page.goto(pathToFileURL(resolve(path)).href);
  const click = name => page.getByRole('button', { name, exact: true }).click();
  const shot = name => page.screenshot({ path: join(screenshots, name + '.png'), fullPage: true });
  const show = async (scope, text) => expect(scope.getByText(text, { exact: true }).first()).toBeVisible({ timeout: 12000 });
  const verify = async scope => {
    for (const text of ['实际 3 秒', '预期 5 秒', '发现差异', '1.4 s', '4.4 s']) await show(scope, text);
  };
  page.on('pageerror', () => issues.push('script'));
  page.on('request', r => { if (/^(https?|wss?):/.test(r.url())) issues.push('network'); });
  page.setDefaultTimeout(12000);
  await go(studio);
  const delay = page.getByRole('spinbutton', { name: '车外关门延时' });
  await expect(delay).toHaveValue('5');
  await shot('01-original');
  await click('减少一秒');
  await click('减少一秒');
  await expect(delay).toHaveValue('3');
  const save = page.waitForEvent('download');
  await click('保存工程');
  await (await save).saveAs(saved);
  assert.deepEqual(readFileSync(saved), readFileSync('tests/fixtures/m2/demo-v2-3s.cvproj'));
  await click('关闭工程');
  await click('重新打开');
  await expect(delay).toHaveValue('3');
  await page.reload();
  await expect(delay).toHaveValue('5');
  await page.locator('input[type=file]').setInputFiles(saved);
  await expect(delay).toHaveValue('3');
  await show(page, '车内延时 7 秒');
  await click('开始仿真');
  await verify(page);
  await shot('02-editor');
  await click('预览与导出');
  const dialog = page.getByRole('dialog', { name: '预览与导出' });
  await show(dialog, '预览已就绪');
  const child = dialog.frameLocator('iframe');
  await child.getByRole('button', { name: '播放演示' }).click();
  await verify(child);
  const action = dialog.getByRole('button', { name: '导出独立 HTML' });
  await expect(action).toBeDisabled();
  await dialog.getByRole('textbox').fill('M2-REHEARSAL-ONLY');
  await dialog.getByRole('checkbox').check();
  await shot('03-preview');
  const download = page.waitForEvent('download');
  await action.click();
  const exported = await download;
  const target = join(files, exported.suggestedFilename());
  await exported.saveAs(target);
  await dialog.locator('input[type=file]').setInputFiles(target);
  await show(dialog, '回读一致');
  const bytes = readFileSync(target);
  assert.deepEqual(Buffer.from(await dialog.locator('iframe').getAttribute('srcdoc')), bytes);
  const encoded = await page.evaluate(() => new Promise((resolve, reject) => {
    const request = indexedDB.open('cv-studio-m2', 1);
    request.onerror = () => reject(new Error('Cannot read rehearsal'));
    request.onsuccess = () => {
      const db = request.result;
      const read = db.transaction('rehearsals').objectStore('rehearsals').getAll();
      read.onerror = () => reject(new Error('Missing record'));
      read.onsuccess = () => {
        if (read.result.length !== 1) return reject(new Error('Unexpected record count'));
        const [data] = read.result;
        let text = '';
        for (let n = 0; n < data.length; n += 8192) text += String.fromCharCode(...data.subarray(n, n + 8192));
        db.close();
        resolve(btoa(text));
      };
    };
  }));
  const record = Buffer.from(encoded, 'base64');
  writeFileSync(join(files, '内部记录-' + sha(record) + '.zip'), record, { flag: 'wx' });
  const player = join(standalone, 'Door-2.html');
  copyFileSync(target, player);
  assert.deepEqual(readdirSync(standalone), ['Door-2.html']);
  await go(player);
  await show(page, '自由操作');
  await click('播放演示');
  await verify(page);
  await shot('04-player');
  await click('English');
  await show(page, 'Actual 3 s');
  await show(page, 'Expected 5 s');
  await click('Side');
  await shot('05-english');
  assert.deepEqual(issues, []);
  const evidence = {
    browser: browser.version(), channel, offline: true,
    outsideMs: 3000, expectedMs: 5000, insideMs: 7000, openedAt: 1400, closingAt: 4400,
    hashes: { studio: sha(readFileSync(studio)), project: sha(readFileSync(saved)), record: sha(record), html: sha(bytes) },
  };
  writeFileSync(join(screenshots, 'rehearsal.json'), JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
} finally { await browser.close(); }
// Independently check the internal record and use a new browser process and
// empty directory with a different filename, as on the Windows runner.
await verifyDelivery(files, readFileSync(saved), [channel]);
console.log('Verified offline rehearsal:', root);
