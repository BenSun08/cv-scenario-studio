import { expect, test as base, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { sep } from 'node:path';

// Set in global setup only after extracting and verifying the delivery archive.
// No fallback to the development server or the original dist directory.
export const demoUrl = process.env.CV_M1_URL!;
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const click = (page: Page, name: string) => button(page, name).click();
export const settle = (page: Page) => page.evaluate(() => new Promise<void>(done =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));

export const test = base.extend<{ isolatedStartup: boolean }>({
  isolatedStartup: [false, { option: true }],
  page: async ({ page, context, browser, isolatedStartup }, use, info) => {
    if (!demoUrl?.startsWith('file:') || !process.env.CV_M1_ZIP_SHA256) {
      throw new Error('Offline package setup did not supply a verified file');
    }
    const errors: string[] = [], warnings: string[] = [], requests: string[] = [];
    const allowed = isolatedStartup ? pathToFileURL(info.outputDir + sep).href : demoUrl;
    context.on('request', req => {
      const url = req.url();
      const accepted = req.isNavigationRequest() && req.resourceType() === 'document' &&
        (isolatedStartup ? url.startsWith(allowed) : url === allowed);
      // Keep file names in evidence without storing the temporary folder or user name.
      requests.push(accepted ? 'file:…/' + new URL(url).pathname.split('/').at(-1) : url.slice(0, 300));
      if (!accepted) errors.push('Unexpected request ' + url.slice(0, 300));
    });
    context.on('requestfailed', req => errors.push('Failed request ' + req.url().slice(0, 300)));
    context.on('page', child => {
      if (child !== page) errors.push('Unexpected additional page');
    });
    context.on('weberror', event => errors.push(event.error().message));
    context.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await context.route(/^(https?|wss?):/i, route => route.abort());
    await context.routeWebSocket(/.*/, socket => {
      errors.push('Unexpected socket ' + socket.url());
      return socket.close();
    });
    await use(page);
    const evidence = {
      title: info.title, isolatedStartup, archiveSHA256: process.env.CV_M1_ZIP_SHA256,
      browser: browser.version(), viewport: page.viewportSize(), deviceScaleFactor: await page.evaluate(() => devicePixelRatio),
      offline: await page.evaluate(() => !navigator.onLine), requests, warnings, errors,
    };
    await writeFile(info.outputPath('browser.json'), JSON.stringify(evidence, null, 2));
    expect(errors).toEqual([]);
    expect(requests.length).toBeGreaterThan(0);
    expect(evidence.offline).toBe(true);
  },
});
