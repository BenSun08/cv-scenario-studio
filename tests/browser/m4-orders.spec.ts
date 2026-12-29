import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { pendingInitial } from '../studio/pending-input';
import { encodeEngineering, openEngineering } from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

const url = pathToFileURL(resolve('apps/studio/dist/index.html')).href + '#m4';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function upload(page: Page, buffer: Buffer, name = 'EXAMPLE.cvproj') {
  await page.locator('input[type=file][accept=".cvproj"]').setInputFiles({ name, buffer, mimeType: 'application/octet-stream' });
}
async function save(page: Page) {
  const download = page.waitForEvent('download');
  await button(page, '保存工程').click();
  return readFile(await (await download).path());
}
test('M4 saves the blank UI order with independent initial values, retaining unsubmitted input across views', async ({ page }) => {
  await page.goto(url);
  await button(page, '新建订单').click();
  await page.getByLabel('新订单号').fill('DEMO-ARCH-001');
  await page.getByLabel('单节三门', { exact: true }).check();
  await page.getByLabel('默认语言').selectOption('zh');
  await button(page, '建立工程').click();
  await page.getByLabel('工程备注').fill('Unsubmitted text');
  await button(page, '来源核实').click();
  await expect(button(page, '保存工程')).toBeDisabled();
  await button(page, '订单与初态').click();
  await expect(page.getByLabel('工程备注')).toHaveValue('Unsubmitted text');
  page.once('dialog', d => void d.dismiss());
  await button(page, '返回订单库').click();
  await button(page, '恢复原文').click();
  await page.getByLabel('初态 · 乘客自助开门使能').check();
  await page.getByLabel('初态 · 婴儿车模式').check();
  await page.getByLabel('初态 · 1 号门打开').check();
  await page.getByLabel('初态 · 2 号门防夹').check();
  await button(page, '撤销').click();
  await expect(page.getByLabel('初态 · 2 号门防夹')).not.toBeChecked();
  await button(page, '重做').click();
  await button(page, '试演初态').click();
  await expect(page.getByText('试演中 · 订单初态', { exact: true })).toBeVisible();
  await button(page, '切换试演电源').click();
  await expect(page.getByText('试演电源关', { exact: true })).toBeVisible();
  const bytes = await save(page);
  const opened = await openEngineering(bytes, sampleResources());
  if (opened.status !== 'ready') throw Error(opened.issues.join());
  expect(opened.project.order.initial).toEqual({ power: true, on: ['enable','stroller'], open: ['D1'], obstructed: ['D2'] });
  expect(opened.project.order.note).not.toContain('Unsubmitted');
  await page.goto('about:blank');
  await page.goto(url);
  await upload(page, bytes);
  await button(page, '打开工程').click();
  await expect(page.getByLabel('初态 · 电源')).toBeChecked();
  await expect(page.getByLabel('初态 · 2 号门防夹')).toBeChecked();
});

test('M4 TEST-015 opens the same file only once, distinguishes its descendant and preserves every non-edited member', async ({ page }) => {
  const original = makeSample();
  const file = await packageSample(original);
  await page.goto(url);
  await upload(page, file);
  await expect(button(page, '打开工程')).toBeEnabled();
  await upload(page, file, 'OtherName.cvproj');
  await expect(page.getByText(/同一副本，已定位/)).toBeVisible();
  await expect(page.locator('.order-row')).toHaveCount(1);
  await page.getByLabel('按订单号').fill('NOT-THIS');
  await expect(page.locator('.order-row')).toHaveCount(0);
  await button(page, '清除筛选').click();
  await button(page, '打开工程').click();
  await page.getByLabel('初态 · 乘客自助开门使能').check();
  const bytes = await save(page);
  const opened = await openEngineering(bytes, sampleResources());
  if (opened.status !== 'ready') throw Error(opened.issues.join());
  const { manifest, studio, ...members } = opened.project;
  expect(studio.history).toEqual([original.manifest.snapshot]);
  expect(manifest.workingSave).toBe(10);
  const expected = structuredClone(original);
  expected.order.initial.on.push('release-key');
  expect({ ...members, manifest: original.manifest }).toEqual(expected);
  await button(page, '返回订单库').click();
  await upload(page, bytes);
  await expect(page.getByText(/后续保存/).first()).toBeVisible();
  await button(page, '查看差异').click();
  await expect(page.getByText('order.json#/initial/on/0')).toBeVisible();
  await button(page, '关闭比较').click();
  await button(page, '打开工程').click();
  await expect(page.getByLabel('初态 · 乘客自助开门使能')).toBeChecked();
});

test('M4 reference copy inherits selected flows, confirms sources as one transaction and locates unresolved items', async ({ page }) => {
  await page.goto(url);
  await upload(page, await packageSample(makeSample('pending')));
  await button(page, '参考新建').click();
  await page.getByLabel('新订单号').fill('REUSE-1');
  await page.getByLabel('继承 · 草稿专用').uncheck();
  await button(page, '建立工程').click();
  await button(page, '来源核实').click();
  await button(page, '定位 former-enable').click();
  const focused = await page.getByTestId('selected-id').innerText();
  await button(page, '差异').click();
  await expect(page.getByTestId('selected-id')).toHaveText(focused);
  await button(page, '来源核实').click();
  await button(page, '批量核实').click();
  await expect(page.getByText('先处理失效引用或核实实装').first()).toBeVisible();
  await expect(button(page, '确认所选')).toBeDisabled();
  await page.getByLabel('核实依据').fill('技术表 · 合成 01');
  await button(page, '确认所选').click();
  await button(page, '撤销').click();
  await button(page, '重做').click();
  const doc = await openEngineering(await save(page), sampleResources());
  if (doc.status !== 'pending') throw Error('Lost unresolved target');
  expect(doc.project.studio.mapping!.some(m => m.from === 'private-trip')).toBe(false);
  expect(doc.project.scenarios.selected).toEqual([]);
  expect(doc.project.sources.records.find(s => s.note === '技术表 · 合成 01')).toBeTruthy();
  expect(doc.project.sources.pending[0]!.target).toBe('former-enable');
});

test('M4 shows installation separately from the switch value and a missing count, with a reversible review', async ({ page }) => {
  await page.goto(url);
  await button(page, '新建订单').click();
  await page.getByLabel('新订单号').fill('EQUIPMENT-3');
  await button(page, '建立工程').click();
  await button(page, '来源核实').click();
  await page.getByLabel('检索来源').fill('enable');
  await page.locator('.source-item').filter({ hasText: /^enabledevices/ }).first().click();
  await expect(page.getByText('已装 · 关闭', { exact: true })).toBeVisible();
  await button(page, '核对实装').click();
  await page.getByLabel('设备有无').selectOption('unknown');
  await expect(page.getByText(/影响范围/)).toBeVisible();
  await button(page, '应用实装').click();
  await expect(page.getByText('实装未知', { exact: true })).toBeVisible();
  await button(page, '订单与初态').click();
  await expect(page.getByLabel('初态 · 乘客自助开门使能')).toBeDisabled();
  await button(page, '撤销').click();
  await expect(page.getByLabel('初态 · 乘客自助开门使能')).toBeEnabled();
  await button(page, '来源核实').click();
  await button(page, '核对实装').click();
  await page.getByLabel('设备有无').selectOption('absent');
  await button(page, '应用实装').click();
  await expect(page.getByText('未配备', { exact: true })).toBeVisible();
  await button(page, '撤销').click();
  await button(page, '核对实装').click();
  await page.getByLabel('实装数量').fill('');
  await button(page, '应用实装').click();
  await expect(page.getByText('数量未知', { exact: true })).toBeVisible();
});

test('M4 uncommitted reconnection survives view changes. New and edit dialogs guard window close', async ({ page }) => {
  await page.goto(url);
  const guarded = () => page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })));
  await button(page, '新建订单').click();
  await page.getByLabel('新订单号').fill('IN-PROGRESS');
  const newProtected = await guarded();
  await button(page, '取消').click();
  await upload(page, await packageSample(makeSample('pending')));
  await button(page, '打开工程').click();
  await button(page, '来源核实').click();
  await button(page, '定位 former-enable').click();
  await button(page, '修改来源').first().click();
  await page.getByLabel('来源位置').fill('local pending');
  const editProtected = await guarded();
  await button(page, '取消').click();
  expect.soft([newProtected,editProtected]).toEqual([true,true]);
  const choose = page.getByLabel('替换 former-enable');
  await choose.selectOption('release-key');
  await button(page, '差异').click();
  expect.soft(await guarded()).toBe(true);
  await button(page, '来源核实').click();
  await expect(choose).toHaveValue('release-key', { timeout: 1000 });
  await expect(button(page, '保存工程')).toBeDisabled();
  await choose.selectOption('');
  await expect(button(page, '保存工程')).toBeEnabled();
  await expect.poll(guarded).toBe(false);
});

test('M4 inaccessible comparison copy does not block opening a readable order or creating a reference', async ({ page }) => {
  await page.goto(url);
  await upload(page,await packageSample(makeSample()),'old.cvproj');
  await expect(button(page,'打开工程')).toBeEnabled();
  // Simulate the OS losing access between indexing and rereading the peer.
  await page.evaluate(() => {
    const read = File.prototype.arrayBuffer;
    File.prototype.arrayBuffer = function() {
      if (this.name === 'old.cvproj') return Promise.reject(new DOMException('peer unavailable','NotReadableError'));
      return read.call(this);
    };
  });
  await upload(page,await packageSample(makeSample('pending')),'readable.cvproj');
  await expect(page.getByRole('alert')).toContainText('peer unavailable');
  await expect(button(page,'打开工程')).toBeEnabled({timeout:1500});
  await expect(button(page,'继续修订')).toBeEnabled();
  await expect(button(page,'参考新建')).toBeEnabled();
  await expect(button(page,'查看差异')).toHaveCount(0);
  await button(page,'打开工程').click();
  await expect(page.getByText(/former-enable/).first()).toBeVisible();
});

test('M4 preserves the unresolved initial switch and its uncommitted replacement when the first switch turns off',async({page})=>{
  await page.goto(url);
  const bytes = await encodeEngineering(pendingInitial('on'),sampleResources());
  await upload(page,Buffer.from(bytes));
  await button(page,'打开工程').click();
  await button(page,'来源核实').click();
  await button(page,'定位 former-switch').click();
  const choose = page.getByLabel('替换 former-switch');
  await choose.selectOption('stroller');
  await button(page,'订单与初态').click();
  await page.getByLabel('初态 · 乘客自助开门使能').uncheck();
  await button(page,'来源核实').click();
  await expect(choose).toHaveValue('stroller');
  await expect(button(page,'保存工程')).toBeDisabled();
  await button(page,'重新关联').click();
  const saved = await openEngineering(await save(page),sampleResources());
  if (saved.status==='protected') throw Error('expected editable copy');
  expect(saved.project.order.initial.on).toEqual(['stroller']);
  expect(saved.project.sources.pending).toEqual([]);
});
