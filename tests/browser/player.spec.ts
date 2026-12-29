import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const url = pathToFileURL(resolve('apps/player/dist/index.html')).href;

test('an offline order starts free, plays the five-second reference and changes language without a reset', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 160)); });
  page.on('request', req => { if (!req.url().startsWith('data:') && req.url() !== url) errors.push(req.url()); });
  page.setDefaultTimeout(3500); await page.goto(url);
  await expect(page.getByText('自由操作', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '按下乘客按钮' })).toHaveCount(0);
  await page.getByRole('button', { name: '播放演示' }).click();
  await expect(page.getByText('1.4 s', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.getByText('Actual 5 s', { exact: true })).toBeVisible({ timeout: 8500 });
  await expect(page.getByText('Matches', { exact: true })).toBeVisible();
  await expect(page.getByText('6.4 s', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: '中文' }).click();
  await expect(page.getByText('实际 5 秒', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('markers only locate, independent controls drive requests, audio, holds and power', async ({ page }) => {
  page.setDefaultTimeout(3500); await page.goto(url);
  await page.getByRole('button', { name: '普通乘客下车', exact: true }).click();
  await page.getByRole('button', { name: '定位普通乘客下车' }).click();
  await expect(page.getByText('暂无请求', { exact: true })).toBeVisible();
  const physical = page.getByRole('button', { name: '按下乘客按钮', exact: true });
  await physical.click();
  await expect(page.getByText('鸣响中', { exact: true })).toBeVisible();
  await expect(page.getByText('STOP 亮', { exact: true })).toBeVisible();
  await expect.poll(() => page.locator('audio').evaluate(a => (a as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '一键清除效果' }).click();
  await expect(page.getByText('STOP 灭', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '手动操作2 号门', exact: true }).click();
  await page.getByRole('button', { name: '2 号门防夹', exact: true }).click();
  await expect(page.getByText('防夹保持', { exact: true })).toBeVisible();
  await page.getByRole('switch', { name: '电源' }).click();
  await expect(page.getByRole('switch', { name: '电源' })).toHaveAttribute('aria-checked', 'false');
  await expect(physical).toBeDisabled();
  expect(await page.locator('img').first().evaluate(img => img instanceof HTMLImageElement ? img.naturalWidth : 0)).toBeGreaterThan(0);
});
