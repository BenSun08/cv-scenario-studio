import { expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { encodeProject, example, withDelay } from '@cv/project';

const url = pathToFileURL(resolve('apps/studio/dist/index.html')).href;
const reason = 'SYNTHETIC-REASON · 提前关闭演示';
const title = '测试"</script><script>window.injected=true</script>\n车外 & <img src="https://example.invalid/test"> 🚍';
const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
async function open(page: Page) {
  page.setDefaultTimeout(8000);
  await page.goto(url);
  await expect(page.getByRole('spinbutton')).toHaveValue('5');
  const data = withDelay(example(), 3000);
  data.order.texts.find(t => t.id === 'title-out')!.zh = title;
  await page.locator('input[type=file]').setInputFiles({
    name: '对照.cvproj', mimeType: 'application/octet-stream', buffer: Buffer.from(await encodeProject(data)),
  });
  await expect(page.getByRole('spinbutton')).toHaveValue('3');
  await page.getByRole('button', { name: '预览与导出' }).click();
  return page.getByRole('dialog', { name: '预览与导出' });
}

test('offline sandbox and the isolated exported bytes both measure three vs five seconds', async ({ page, context }, info) => {
  test.setTimeout(60000);
  const issues: string[] = [];
  context.on('request', r => { if (/^(https?|wss?):/.test(r.url())) issues.push(r.url()); });
  page.on('pageerror', e => issues.push(e.message));
  const dialog = await open(page);
  const frame = dialog.frameLocator('iframe');
  await expect(dialog.getByText('预览已就绪', { exact: true })).toBeVisible({ timeout: 10000 });
  const preview = dialog.locator('iframe');
  await expect(preview).toHaveAttribute('sandbox', 'allow-scripts');
  const src = await preview.getAttribute('srcdoc');
  expect(src).toBeTruthy();
  const check = await frame.locator('body').evaluate(async () => {
    const rejected = (fn: () => unknown) => { try { fn(); return false; } catch { return true; } };
    return {
      parent: rejected(() => parent.document), storage: rejected(() => localStorage.length),
      ipc: '__TAURI_INTERNALS__' in window, injected: 'injected' in window, images: document.images.length,
      network: await fetch('https://example.invalid/blocked').then(() => 'permitted', () => 'refused'),
    };
  });
  expect(check).toEqual({ parent: true, storage: true, ipc: false, injected: false, images: 1, network: 'refused' });
  await expect(frame.locator('.demo h3')).toHaveText(title);
  await frame.getByRole('button', { name: '播放演示' }).click();
  await expect(frame.getByText('实际 3 秒', { exact: true })).toBeVisible({ timeout: 9000 });
  await expect(frame.getByText('预期 5 秒', { exact: true })).toBeVisible();
  await expect(frame.getByText('发现差异', { exact: true })).toBeVisible();
  await frame.getByRole('button', { name: 'English' }).click();
  await expect(frame.getByText('Actual 3 s', { exact: true })).toBeVisible();
  const output = dialog.getByRole('button', { name: '导出独立 HTML' });
  await expect(output).toBeDisabled();
  await dialog.getByRole('textbox', { name: '保留原因' }).fill('  ');
  await dialog.getByRole('checkbox', { name: '确认保留差异' }).check();
  await expect(output).toBeDisabled();
  await dialog.getByRole('textbox', { name: '保留原因' }).fill(reason);
  const download = page.waitForEvent('download');
  await output.click();
  const dir = info.outputPath('单独复制');
  await mkdir(dir, { recursive: true });
  const file = resolve(dir, '演示.html');
  await (await download).saveAs(file);
  expect(await readdir(dir)).toEqual(['演示.html']);
  const bytes = await readFile(file);
  expect(bytes.equals(Buffer.from(src!))).toBe(true);
  await expect(dialog.getByText(digest(bytes), { exact: true })).toBeVisible();
  const html = bytes.toString('utf8');
  const data = decodeURIComponent(html.match(/name="cv-order" content="([^"]+)"/)![1]!);
  expect(html + data).not.toMatch(/ENGINEERING ONLY|EXCLUDED|未选流程专属说明|internal-case|SYNTHETIC-REASON|fixture-ref|flow-in|__TAURI|probe_workspace|read_project|cvproj/);
  expect(JSON.parse(data).flows).toHaveLength(1);
  expect(html).toMatch(/data:image\/png;base64,/);
  expect(html).toMatch(/data:audio\/wav;base64,/);
  expect(html).toContain('Permission is hereby granted');
  const verify = dialog.locator('input[type=file]');
  const bad = info.outputPath('changed.html');
  await writeFile(bad, Buffer.concat([bytes, Buffer.from('\n')]));
  await verify.setInputFiles(bad);
  await expect(dialog.getByRole('alert')).toContainText('不一致');
  await verify.setInputFiles(file);
  await expect(dialog.getByText('回读一致', { exact: true })).toBeVisible();
  const external = await context.newPage();
  external.on('pageerror', e => issues.push(e.message));
  await external.goto(pathToFileURL(file).href);
  await expect(external.getByText('自由操作', { exact: true })).toBeVisible();
  await expect(external.locator('.demo h3')).toHaveText(title);
  await external.getByRole('button', { name: '播放演示' }).click();
  await expect(external.getByText('实际 3 秒', { exact: true })).toBeVisible({ timeout: 9000 });
  await expect(external.getByText('预期 5 秒', { exact: true })).toBeVisible();
  await expect(external.getByText('发现差异', { exact: true })).toBeVisible();
  for (const at of ['1.4 s', '4.4 s']) await expect(external.getByText(at, { exact: true }).first()).toBeVisible();
  expect(issues).toEqual([]);
});

test('reopening the same candidate rejects a real late receipt and every wrong sender', async ({ page }) => {
  type Capture = Window & { block?: boolean; firstAck?: Record<string, unknown>; secondAck?: Record<string, unknown> };
  await page.addInitScript(() => {
    if (window !== window.top) return;
    const host = window as Capture;
    window.addEventListener('message', e => {
      if (!e.isTrusted || e.data?.type !== 'cv-ready-v1') return;
      if (!host.block) host.firstAck = e.data;
      else {
        host.secondAck = e.data;
        e.stopImmediatePropagation();
      }
    }, true);
  });
  const dialog = await open(page);
  const status = dialog.getByText('预览已就绪', { exact: true });
  await expect(status).toBeVisible({ timeout: 10000 });
  const digest = await dialog.locator('code').first().textContent();
  await page.evaluate(() => { (window as Capture).block = true; });
  await dialog.getByRole('button', { name: '重新预览' }).click();
  await page.waitForFunction(() => !!(window as Capture).secondAck);
  expect(await dialog.locator('code').first().textContent()).toBe(digest);
  const button = dialog.getByRole('button', { name: '导出独立 HTML' });
  await dialog.getByRole('textbox', { name: '保留原因' }).fill(reason);
  await dialog.getByRole('checkbox', { name: '确认保留差异' }).check();
  const pair = await page.evaluate(() => {
    const host = window as Capture;
    const current = document.querySelector('iframe')!.contentWindow!;
    const old = host.firstAck!;
    const next = host.secondAck!;
    const send = (data: unknown, source: Window) =>
      window.dispatchEvent(new MessageEvent('message', { origin: 'null', source, data }));
    send(old, current);
    send(next, window);
    send({ ...next, id: crypto.randomUUID() }, current);
    send({ ...next, extra: 'field' }, current);
    return [old.id === next.id, old.session !== next.session];
  });
  expect(pair).toEqual([true, true]);
  await expect(status).toHaveCount(0);
  await expect(button).toBeDisabled();
  await page.evaluate(() => { (window as Capture).block = false; });
  await expect(status).toBeVisible({ timeout: 8000 });
  await expect(button).toBeEnabled();
});
