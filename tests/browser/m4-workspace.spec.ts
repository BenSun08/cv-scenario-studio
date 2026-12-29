import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openEngineering } from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

const url = pathToFileURL(resolve('apps/studio/dist/index.html')).href + '#m4';
test('M4 browser copies keep private notes, do not touch caches and cannot edit unsupported data', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()); });
  await page.goto(url);
  await expect(page.getByRole('heading', { name: '订单库' })).toBeVisible();
  const upload = page.locator('input[type=file][accept=".cvproj"]');
  const load = async (buffer: Buffer) => upload.setInputFiles({ name: 'ORBIT-417.cvproj', mimeType: 'application/octet-stream', buffer });
  await load(await packageSample(makeSample('unsupported')));
  await expect(page.getByText(/split-service-v2/)).toBeVisible();
  await expect(page.getByRole('button', { name: '打开工程', exact: true })).toHaveCount(0);
  await load(await packageSample(makeSample('pending')));
  await expect(page.getByText(/1 项未决引用/)).toBeVisible();
  await expect(page.getByText(/former-enable/).first()).toBeHidden();
  await page.getByText('查看工程详情',{exact:true}).click();
  await expect(page.getByText(/former-enable/).first()).toBeVisible();
  await load(await packageSample(makeSample()));
  await page.getByRole('button', { name: '打开工程', exact: true }).click();
  await page.getByLabel('工程备注').fill('Only the engineering file contains this');
  await page.getByRole('button', { name: '应用备注' }).click();
  await expect(page.getByText('有未保存修改', { exact: true })).toBeVisible();
  const saving = page.waitForEvent('download');
  await page.getByRole('button', { name: '保存工程', exact: true }).click();
  const bytes = await readFile(await (await saving).path());
  const file = await openEngineering(bytes, sampleResources());
  if (file.status !== 'ready') throw Error(file.issues.join());
  expect(file.project.order.note).toBe('Only the engineering file contains this');
  expect(file.project.manifest.workingSave).toBe(10);
  await page.getByRole('button', { name: '返回订单库' }).click();
  await load(bytes);
  await page.getByRole('button', { name: '打开工程', exact: true }).click();
  await expect(page.getByLabel('工程备注')).toHaveValue('Only the engineering file contains this');
  expect(await page.evaluate(async () => [localStorage.length, sessionStorage.length, (await indexedDB.databases()).length]))
    .toEqual([0, 0, 0]);
  expect(errors).toEqual([]);
});

test('M4 writes a note and its field provenance in the same transaction', async ({ page }) => {
  await page.goto(url);
  const input = makeSample();
  const owner = input.order.id;
  input.sources.records.push({ id: 'source-note', owner, field: '/note', current: 'order.json#/note',
    origin: 'reference', version: 'edition-1', locator: 'internal-spec/1', reference: input.order.note,
    checkedValue: input.order.note, overridden: false, state: 'verified', note: 'checked' });
  const buffer = await packageSample(input);
  await page.locator('input[type=file][accept=".cvproj"]').setInputFiles({ name: 'Note.cvproj',
    mimeType: 'application/octet-stream', buffer });
  await page.getByRole('button', { name: '打开工程', exact: true }).click();
  await page.getByLabel('工程备注').fill('Revised note');
  await page.getByRole('button', { name: '应用备注' }).click();
  const download = page.waitForEvent('download', { timeout: 5000 });
  await page.getByRole('button', { name: '保存工程', exact: true }).click();
  const result = await openEngineering(await readFile(await (await download).path()), sampleResources());
  if (result.status === 'protected') throw Error(result.issues.join());
  expect(result.project.sources.records.find(r => r.id === 'source-note')).toMatchObject({
    owner, field: '/note', reference: input.order.note, checkedValue: 'Revised note', overridden: true, state: 'pending',
  });
  expect(result.project.sources.overrides).toContain('source-note');
});
