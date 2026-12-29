import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { openEngineering } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';

export const url = pathToFileURL(resolve('apps/studio/dist/index.html')).href + '#m4';
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const click = (page: Page, name: string) => button(page, name).click();
export const label = (page: Page, name: string) => page.getByLabel(name, { exact: true });
export async function upload(page: Page, buffer: Buffer, name = 'EXAMPLE.cvproj') {
  await page.locator('input[type=file][accept=".cvproj"]').setInputFiles({ name, buffer, mimeType: 'application/octet-stream' });
}
export async function open(page: Page, bytes: Buffer) {
  await page.goto('about:blank');
  await page.goto(url);
  await upload(page, bytes);
  await click(page, '打开工程');
}
export async function save(page: Page) {
  const download = page.waitForEvent('download');
  await click(page, '保存工程');
  return readFile(await (await download).path());
}
export async function readOrder(page: Page) {
  const bytes = await save(page);
  const result = await openEngineering(bytes, studioResources());
  if (result.status === 'protected') throw Error(result.issues.join());
  return { ...result, bytes };
}
export async function create(page: Page, layout = '单节三门', number = 'DEMO-ARCH-001') {
  await page.goto(url);
  await click(page, '新建订单');
  await label(page, '新订单号').fill(number);
  await label(page, layout).check();
  await click(page, '建立工程');
}

export const device = (page:Page, id:string) => page.locator('button.device-row[data-device-id="' + id + '"]');
export async function selectedId(page:Page) {
  const id = await page.getByTestId('selected-id').getAttribute('data-id');
  if (!id) throw Error('Missing selected object identity');
  return id;
}
