import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

// The sandbox must positively deny an IPC read. Missing replies are failures.
test('the desktop probe distinguishes a blocked read from a broken or overprivileged guest', async ({ page }) => {
  const source = await readFile('tools/guest-check.js', 'utf8');
  await page.goto(pathToFileURL(resolve('apps/studio/dist/index.html')).href);
  const probe = (setup: string) => page.evaluate(({ setup, source }) => new Promise<string>(resolve => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="connect-src \'none\'">' +
      '<script>' + setup + '\n' + source + '</script>';
    const timer = window.setTimeout(() => finish('timeout'), 1200);
    function finish(outcome: string) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      frame.remove();
      resolve(outcome);
    }
    function receive(event: MessageEvent) {
      if (event.source === frame.contentWindow && event.origin === 'null' &&
          event.data?.type === 'cv-sandbox-probe' && !event.data.outcome.startsWith('checking-'))
        finish(event.data.outcome);
    }
    window.addEventListener('message', receive);
    document.body.append(frame);
  }), { setup, source });
  expect(await probe('')).toBe('blocked');
  expect(await probe('window.__CV_EDITOR_KEY__ = "test";')).toBe('unsafe');
  expect(await probe('window.__TAURI_INTERNALS__ = { invoke: async () => "private" };')).toBe('unsafe');
  expect(await probe(`window.__TAURI_INTERNALS__ = {
    invoke: cmd => fetch("http://ipc.localhost/" + cmd).catch(() => new Promise(() => {}))
  };`)).toBe('blocked');
  expect(await probe('window.__TAURI_INTERNALS__ = { invoke: async () => { throw Error(); } };')).toBe('refused');
  expect(await probe('window.__TAURI_INTERNALS__ = { invoke: () => new Promise(() => {}) };')).toBe('timeout');
});
