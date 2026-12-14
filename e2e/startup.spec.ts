import { expect, test } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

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
});
