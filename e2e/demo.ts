import { expect, test as base, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

export const demoUrl = pathToFileURL(resolve('dist/index.html')).href;
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const click = (page: Page, name: string) => button(page, name).click();
export const settle = (page: Page) => page.evaluate(() => new Promise<void>(done =>
  requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done())))));

export const test = base.extend({
  page: async ({ page, browser }, use, info) => {
    const errors: string[] = [], warnings: string[] = [], requests: string[] = [];
    page.on('request', req => requests.push(req.url().slice(0, 400)));
    page.on('websocket', socket => errors.push('Unexpected socket ' + socket.url()));
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await page.route(/^(https?|wss?):/i, route => route.abort());
    await use(page);
    const evidence = { chrome: browser.version(), requests, warnings, errors };
    await info.attach('browser', { body: JSON.stringify(evidence), contentType: 'application/json' });
    expect(errors).toEqual([]);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.filter(url => url !== demoUrl)).toEqual([]);
  },
});
