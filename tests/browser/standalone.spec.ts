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
    expect(errors).toEqual([]);
  });
}
