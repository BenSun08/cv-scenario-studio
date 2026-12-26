import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { decodeProject, example, withDelay } from '@cv/project';

const app = pathToFileURL(resolve('apps/studio/dist/index.html')).href;
test('edit, save, close and reopen, including a real portable project and a failed import', async ({ page }) => {
  await page.goto(app);
  const delay = page.getByRole('spinbutton', { name: '车外关门延时' });
  await expect(delay).toHaveValue('5');
  await expect(page.getByText('车内延时 7 秒', { exact: true })).toBeVisible();
  await expect(page.getByRole('group', { name: '车外延时 5 秒', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '减少一秒' }).click();
  await expect(page.getByRole('group', { name: '车外延时 4 秒', exact: true })).toBeVisible();
  await delay.fill('3');
  await expect(page.getByRole('group', { name: '车外延时 3 秒', exact: true })).toBeVisible();
  await expect(page.getByText('未保存', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '撤销' }).click();
  await expect(delay).toHaveValue('4');
  await page.getByRole('button', { name: '撤销' }).click();
  await expect(delay).toHaveValue('5');
  await page.getByRole('button', { name: '重做' }).click();
  await expect(delay).toHaveValue('4');
  await page.getByRole('button', { name: '重做' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '保存工程', exact: true }).click();
  const path = await (await download).path();
  expect(await decodeProject(await readFile(path))).toEqual(withDelay(example(), 3000));
  await page.getByRole('button', { name: '关闭工程' }).click();
  await page.getByRole('button', { name: '重新打开' }).click();
  await expect(delay).toHaveValue('3');
  await page.reload();
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(delay).toHaveValue('3');
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.cvproj', mimeType: 'application/octet-stream', buffer: Buffer.from('truncated'),
  });
  await expect(page.getByRole('alert')).toContainText('无法打开');
  await expect(delay).toHaveValue('3');
  await page.getByRole('button', { name: '开始仿真' }).click();
  await expect(page.getByText('实际 3 秒', { exact: true })).toBeVisible({ timeout: 9500 });
  await expect(page.getByText('预期 5 秒', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('发现差异', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '重试本步' }).click();
  await page.getByRole('button', { name: '快进至结束' }).click();
  await expect(page.getByText('实际 3 秒', { exact: true })).toBeVisible();
  await expect(page.getByText('第 2 次', { exact: true })).toBeVisible();
});
