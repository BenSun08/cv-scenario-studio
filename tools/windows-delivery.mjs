import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, expect } from '@playwright/test';
import JSZip from 'jszip';
import { sha } from './portable.mjs';

export async function verifyDelivery(root, original, channels = ['msedge', 'chrome']) {
  const files = readdirSync(root);
  const records = files.filter(name => /^内部记录-[\da-f]{64}\.zip$/.test(name));
  const pages = files.filter(name => name.endsWith('.html'));
  assert.equal(records.length, 1);
  assert.equal(pages.length, 1);
  const archive = readFileSync(join(root, records[0]));
  const bytes = readFileSync(join(root, pages[0]));
  assert.equal(records[0], '内部记录-' + sha(archive) + '.zip');
  const zip = await JSZip.loadAsync(archive, { checkCRC32: true });
  const proof = JSON.parse(await zip.file('evidence.json').async('string'));
  assert.equal(proof.receipt.digest, sha(bytes));
  assert.equal(proof.source, sha(original));
  assert.equal(proof.target, pages[0]);
  assert.deepEqual(await zip.file('snapshot.cvproj').async('nodebuffer'), original);
  assert.deepEqual(await zip.file('preview.html').async('nodebuffer'), bytes);
  assert.equal(proof.checks[0].reason, 'M2-REHEARSAL-ONLY');
  assert.equal(proof.checks[0].row.expected, 5000);
  assert.equal(proof.checks[0].row.actual, 3000);
  assert.equal(proof.checks[1].row.result, 'pass');
  const html = bytes.toString('utf8');
  const data = decodeURIComponent(html.match(/name="cv-order" content="([^"]+)"/)[1]);
  assert.equal(JSON.parse(data).flows.length, 1);
  assert.ok(!/ENGINEERING ONLY|EXCLUDED|未选流程专属说明|internal-case|M2-REHEARSAL-ONLY|fixture-ref|flow-in|__TAURI|read_project|cvproj/.test(html + data));

  const dir = mkdtempSync(join(tmpdir(), '独立文件 '));
  const path = join(dir, '演示.html');
  writeFileSync(path, bytes, { flag: 'wx' });
  assert.deepEqual(readdirSync(dir), ['演示.html']);
  for (const channel of channels) {
    const browser = await chromium.launch({ channel });
    try {
      const page = await browser.newPage({ offline: true, viewport: { width: 1366, height: 768 } });
      const issues = [];
      page.on('pageerror', err => issues.push(err.message));
      page.on('request', r => { if (/^(https?|wss?):/.test(r.url())) issues.push(r.url()); });
      await page.goto(pathToFileURL(path).href);
      await page.getByText('自由操作', { exact: true }).waitFor();
      await page.getByRole('button', { name: '播放演示' }).click();
      await expect(page.getByText('实际 3 秒', { exact: true })).toBeVisible({ timeout: 12000 });
      await expect(page.getByText('预期 5 秒', { exact: true })).toBeVisible();
      await expect(page.getByText('发现差异', { exact: true })).toBeVisible();
      for (const at of ['1.4 s', '4.4 s']) await expect(page.getByText(at, { exact: true }).first()).toBeVisible();
      await page.getByRole('button', { name: 'English' }).click();
      await expect(page.getByText('Actual 3 s', { exact: true })).toBeVisible();
      assert.deepEqual(issues, []);
      console.log('Standalone offline', channel, browser.version(), '3 s vs 5 s, SHA-256', sha(bytes), 'bytes', bytes.length);
    } finally { await browser.close(); }
  }
}
