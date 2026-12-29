import { chromium, expect, test, type Page } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

async function layouts(page: Page, three: boolean) {
  page.setDefaultTimeout(5000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(pathToFileURL(resolve('apps/studio/dist/index.html')).href);
  await page.getByRole('button', { name: '布局试验' }).click();
  const lab = page.getByRole('dialog');
  const view = lab.locator('.cv-vehicle');
  await expect(view).toHaveCSS('display', 'flex');
  await expect(view).toHaveAttribute('data-view', three ? '3d' : 'side');
  if (!three) await expect(lab.getByText('3D 不可用 · 平面模式')).toBeVisible();
  const position = async () => {
    const b = await lab.locator('.cv-pin').boundingBox();
    if (!b) throw new Error('Device not visible');
    return b.x + ',' + b.y;
  };
  for (const [layout, kind] of [
    ['solo-2', 'swing-1'], ['solo-3', 'slide-2'], ['artic-3', 'swing-2'], ['artic-4', 'slide-1'],
  ] as const) {
    await lab.getByRole('combobox', { name: '布局', exact: true }).selectOption(layout);
    await lab.getByRole('combobox', { name: '门型', exact: true }).selectOption(kind);
    for (const label of three ? ['3D', '侧视', '俯视', '特写'] : ['侧视', '俯视', '特写']) {
      await lab.getByRole('button', { name: label, exact: true }).click();
      await expect(lab.locator('[data-door]')).toHaveCount(label === '特写' ? 1 : Number(layout.at(-1)));
      await lab.locator('[data-door=D2] span').click();
      await expect(lab.getByText('选中 D2', { exact: true })).toBeVisible();
      await lab.getByRole('combobox', { name: '2 号门挂点' }).selectOption('mounted');
      const opening = lab.getByRole('slider');
      await opening.focus();
      await opening.press('Home');
      const a = await position();
      await opening.press('End');
      expect(await position()).not.toBe(a);
      await lab.getByRole('button', { name: '定位门板按键' }).click();
      await expect(lab.getByText('选中 D2 · mounted', { exact: true })).toBeVisible();
      await lab.getByRole('combobox', { name: '2 号门挂点' }).selectOption('fixed');
      const b = await position();
      await opening.press('Home');
      expect(await position()).toBe(b);
      await lab.getByRole('button', { name: '定位车身按键' }).click();
      await expect(lab.getByText('选中 D2 · fixed', { exact: true })).toBeVisible();
    }
  }
  await page.keyboard.press('Escape');
  await expect(lab).toHaveCount(0);
  await expect(page.getByRole('spinbutton')).toHaveValue('5');
  expect(errors).toEqual([]);
}

test('one door per opening across four layouts and four views', async ({ page }) => {
  test.setTimeout(90000);
  await layouts(page, true);
});

test('the same devices remain interactive without WebGL', async () => {
  test.setTimeout(90000);
  const browser = await chromium.launch({ channel: process.env.CV_BROWSER ?? 'chrome', args: ['--disable-webgl'] });
  try { await layouts(await browser.newPage({ offline: true }), false); }
  finally { await browser.close(); }
});

test('workbench stays within the viewport and invalid input blocks save', async ({ page }) => {
  await page.goto(pathToFileURL(resolve('apps/studio/dist/index.html')).href);
  await page.getByRole('spinbutton').waitFor();
  for (const width of [320, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.getByRole('spinbutton').fill('0');
  await expect(page.getByRole('alert')).toContainText('1 到 60');
  await expect(page.getByRole('button', { name: '保存工程' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '开始仿真' })).toHaveCount(0);
});
