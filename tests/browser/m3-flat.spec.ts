import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const events = (p: Page, kind: string) => p.locator('[data-event="' + kind + '"]');

test.use({ launchOptions: { args: ['--disable-webgl'] } });

test('independent order can run a full obstruction sequence on side and top views', async ({ page }) => {
  const t = new Date('2026-01-01T10:00:00Z');
  await page.clock.install({ time: t });
  await page.clock.pauseAt(new Date(+t + 1000));
  await page.goto(pathToFileURL(resolve('apps/player/dist/customer/orbit.html')).href);
  expect(await page.evaluate(() => !document.createElement('canvas').getContext('webgl2'))).toBe(true);
  await expect(page.locator('.bus-stage')).toHaveAttribute('data-view', 'side');
  await expect(btn(page, '3D')).toBeDisabled();
  await page.locator('.pick-flow select').selectOption('care');
  await btn(page, 'Play demo').click();
  await page.clock.fastForward(3000);
  await btn(page, 'Top').click();
  await btn(page, '中文').click();
  await page.clock.fastForward(7200);
  await expect(page.locator('.transport')).toHaveAttribute('data-status', 'done');
  await expect(page.locator('.step[data-result=pass]')).toHaveCount(5);
  await expect(page.locator('.gate-area[data-id=centre]')).toHaveAttribute('data-state', 'open');
  await btn(page, '操作与响应').click();
  await expect(events(page, 'protection')).toHaveCount(1);
  await expect(events(page, 'protection')).toContainText('防夹重开');
  await btn(page, '退出').click();
  await btn(page, '手动操作2 号门').click();
  await expect(page.locator('.gate-area[data-id=centre]')).toHaveAttribute('data-state', 'closing');
  await btn(page, '触发防夹 · 2 号门').click();
  await page.clock.fastForward(1800);
  await expect(page.locator('.gate-area[data-id=centre]')).toHaveAttribute('data-state', 'open');
  await expect(events(page, 'protection')).toHaveCount(2);
});
