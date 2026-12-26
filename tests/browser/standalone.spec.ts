import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

for (const name of ['studio', 'player']) {
  test(name + ' starts from disk without network access', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', req => errors.push(req.url()));
    page.on('request', req => { if (/^https?:/.test(req.url())) errors.push(req.url()); });
    await page.goto(pathToFileURL(resolve('apps', name, 'dist/index.html')).href);
    await expect(page.getByText('DEMO-ARCH-001', { exact: true }).first()).toBeVisible();
    if (name === 'studio') {
      await page.getByRole('button', { name: '资源许可' }).click({ timeout: 1800 });
      const notices = page.getByRole('dialog', { name: '资源许可' });
      await expect(notices).toContainText('Permission is hereby granted');
      await expect(notices).toContainText('jszip');
      await notices.getByRole('button', { name: '关闭' }).click();
      await expect(notices).toBeHidden();
    }
    expect(errors).toEqual([]);
  });
}
