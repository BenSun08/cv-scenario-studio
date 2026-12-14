import { expect } from '@playwright/test';
import { demoUrl, test } from './demo';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

test.use({ isolatedStartup: true, viewport: { width: 320, height: 740 } });

test('invalid runtime data stops startup before any interaction', async ({ page }, info) => {
  // The normal build gate checks the real package. Corrupt only this isolated test bundle
  // after that gate so the browser exercises the independent startup check.
  const outDir = info.outputPath('invalid');
  await build({
    logLevel: 'error', build: { outDir, emptyOutDir: false },
    plugins: [{
      name: 'test-invalid-buzzer', enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/config/m1-package.ts')) {
          return code + '\nObject.assign(m1Package.bindings[0], { buzzerDurationMs: 0 });';
        }
      },
    }],
  });
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(pathToFileURL(outDir + '/index.html').href);
  await expect(page.getByRole('alert')).toContainText('bindings[0].buzzerDurationMs');
  await expect(page.getByRole('alert')).toContainText('无法启动');
  await expect(page.locator('button,canvas')).toHaveCount(0);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test('identifies an undecodable embedded vehicle image by sheet and path', async ({ page }, info) => {
  const target = info.outputPath('damaged.html');
  const html = await readFile(new URL(demoUrl), 'utf8');
  const data = (await readFile('src/assets/vehicle/artic-4-top.png')).toString('base64');
  expect(html.includes(data)).toBe(true);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html.replace(data, 'AA=='));
  await page.goto(pathToFileURL(target).href);
  await expect(page.getByRole('alert')).toContainText('[RASTER] layouts[3].views.top');
  await expect(page.getByRole('alert')).toContainText('artic-4-top.png');
  await expect(page.locator('button,canvas')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
