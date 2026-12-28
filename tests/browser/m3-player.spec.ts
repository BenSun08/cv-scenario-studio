import { expect, test, type Page } from '@playwright/test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile } from 'node:fs/promises';
import { assembleCustomer } from '@cv/project';
import { customerOrder } from '../../tools/customer-orders';

const file = (name: string) => pathToFileURL(resolve('apps/player/dist/customer', name + '.html')).href;
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const sw = (page: Page, name: string) => page.getByRole('switch', { name, exact: true });
const scene = (page: Page, id: string) => page.locator('[data-scene="' + id + '"]');
const key = (page: Page) => page.locator('.passenger-key').first();
const pin = (page: Page) => page.locator('.device-pin').first();
const manual = (page: Page, id: string) => page.locator('.gate-area[data-id="' + id + '"]');

test('M3 fixed order opens offline, first selection only locates and the shared key activates once', async ({ page }) => {
  const faults: string[] = [];
  page.on('pageerror', error => faults.push(error.message));
  page.on('console', message => { if (message.type() === 'error') faults.push(message.text().slice(0, 200)); });
  page.on('request', req => { if (req.url() !== file('index') && !req.url().startsWith('data:')) faults.push(req.url()); });
  await page.goto(file('index'));
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByText('NOVA-1842', { exact: true })).toBeVisible();
  await expect(key(page)).toHaveCount(0);
  await expect(page.locator('.request-item')).toHaveCount(0);
  await expect(page.locator('.gate-area')).toHaveCount(4);
  await scene(page, 'S01').click();
  await expect(page.locator('.device-pin')).toHaveCount(1);
  await expect(page.locator('.passenger-key')).toHaveCount(1);
  await pin(page).click();
  await expect(page.locator('.request-item')).toHaveCount(0);
  await button(page, 'Boarding').click();
  await scene(page, 'S05').click();
  await expect(key(page)).toHaveAttribute('data-id', 'combo');
  await key(page).click();
  await scene(page, 'S13').click();
  await expect(key(page)).toHaveAttribute('data-id', 'combo');
  await expect(page.locator('.request-item')).toHaveCount(1);
  await expect(page.locator('.indicator[data-lit="true"]')).toHaveCount(2);
  await expect(page.locator('.stop-board')).toHaveAttribute('data-lit', 'true');
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'true');
  await button(page, 'Activity log').click();
  await expect(page.locator('[data-event=pressed]')).toHaveCount(1);
  await button(page, '中文').click();
  await expect(page.locator('[data-event=pressed]')).toContainText('上车辅助');
  await button(page, '清除请求').click();
  await expect(page.locator('.request-item')).toHaveCount(0);
  await button(page, '演示复位').click();
  await expect(key(page)).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  expect(faults).toEqual([]);
});

test('M3 each layout stays usable in exterior, cabin and two flat views with dragging and focus', async ({ page }) => {
  for (const [name, doors] of [['solo-2', 2], ['solo-3', 3], ['artic-3', 3], ['index', 4]] as const) {
    await page.goto(file(name));
    await button(page, 'EN').click();
    await button(page, 'Door requests').click();
    await scene(page, 'S06').click();
    await expect(page.locator('.gate-area')).toHaveCount(doors);
    for (const option of ['3D', 'Interior view', 'Side', 'Top', '3D']) {
      await button(page, option).click();
      await pin(page).click();
      await expect(key(page)).toHaveAttribute('data-id', 'out2');
      await expect(manual(page, 'D2')).toHaveAttribute('data-state', 'closed');
    }
    const rect = (await manual(page, 'D1').boundingBox())!;
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.mouse.move(rect.x + 60, rect.y + rect.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect(manual(page, 'D1')).toHaveAttribute('data-state', 'closed');
    await manual(page, 'D1').click();
    await expect(manual(page, 'D1')).toHaveAttribute('data-state', 'opening');
    await sw(page, 'Door 1').click();
    await expect(manual(page, 'D1')).toHaveAttribute('data-state', /closing|closed/);
  }
});

test('M3 free-only order, no WebGL, keyboard, narrow feedback and bilingual history', async ({ page }) => {
  await page.addInitScript(() => {
    const normal = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', { value(this: HTMLCanvasElement, kind: string) {
      return kind.startsWith('webgl') ? null : normal.call(this, kind as '2d');
    } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(file('solo-2'));
  await expect(page.locator('.bus-stage')).toHaveAttribute('data-view', 'side');
  await expect(page.getByText('预设演示', { exact: true })).toHaveCount(0);
  await button(page, 'EN').click();
  await expect(button(page, 'Play demo')).toHaveCount(0);
  await expect(button(page, 'Start guided demo')).toHaveCount(0);
  await button(page, 'Door requests').click();
  await expect(scene(page, 'S07')).toHaveCount(0);
  await scene(page, 'S06').press('Enter');
  await key(page).press('Space');
  await expect(page.locator('.compact-response')).toBeInViewport();
  await expect(page.locator('.compact-response')).toContainText(/again/);
  await expect(page.locator('[data-event=rejected]').last()).toContainText(/Enable/);
  await sw(page, 'Enable passenger door buttons').click();
  await expect(page.locator('[data-event=rejected]').last()).toContainText(/Enable/);
  await key(page).click();
  await expect(manual(page, 'D2')).toHaveAttribute('data-state', 'opening');
  await button(page, 'Top').click();
  await expect(manual(page, 'D2')).toHaveAttribute('data-state', 'closing', { timeout: 9000 });
  await button(page, 'Simulate obstruction · Door 2').click();
  await expect(manual(page, 'D2')).toHaveAttribute('data-state', /opening|open/);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
});

test('M3 invalid startup refers to the exact missing device, text cannot inject markup', async ({ page }, info) => {
  const template = await readFile('apps/player/dist/customer/template.html', 'utf8');
  const o = customerOrder('solo-2');
  o.model.en = '</script><img src=x onerror=alert(1)>';
  o.language = 'en';
  const safe = assembleCustomer(template, o);
  expect(safe).not.toContain(o.model.en);
  const { writeFile } = await import('node:fs/promises');
  const path = info.outputPath('isolated.html');
  await writeFile(path, safe);
  await page.goto(pathToFileURL(path).href);
  await expect(page.getByText(o.model.en)).toBeVisible();
  o.buttons[0]!.door = 'absent';
  await writeFile(path, template.replace('CV_CUSTOMER_DATA', encodeURIComponent(JSON.stringify(o))));
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('buttons.stop.door');
  await expect(key(page)).toHaveCount(0);
});

test.describe('M3 touch targets', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test('a tap locates, a separate tap presses once, pending and held reasons remain readable', async ({ page }) => {
    await page.goto(file('index'));
    await button(page, 'Door requests').tap();
    await scene(page, 'S07').tap();
    await pin(page).tap();
    await expect(page.locator('.request-item')).toHaveCount(0);
    await key(page).tap();
    await expect(page.locator('.compact-response')).toContainText('No need to press again');
    await expect(page.locator('.request-item')).toHaveCount(1);
    await button(page, '中文').tap();
    await expect(page.locator('.response')).toContainText('无需重按');
    await expect(page.locator('.request-item')).toContainText('剩余');
    await sw(page, '乘客自助开门使能').tap();
    await expect(manual(page, 'D3')).toHaveAttribute('data-state', /open/);
    await page.locator('.compact-response').tap();
    await expect(key(page)).toBeInViewport();
    await button(page, '操作与响应').tap();
    await expect(page.locator('[data-event=pressed]')).toHaveCount(1);
    await expect(page.locator('[data-event=pending]')).toContainText('乘客自助开门使能');
    expect(await page.locator('.gate-area span').first().evaluate(label => label.clientHeight)).toBeLessThan(29);
  });
});

test('M3 media rejection and mute preserve the logical trigger, with no duplicate on language change', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = async () => { throw new DOMException('Unavailable', 'NotAllowedError'); };
  });
  await page.goto(file('index'));
  await scene(page, 'S01').click();
  await key(page).click();
  await expect(page.locator('.buzzer')).toContainText('Audio blocked');
  await button(page, 'Mute').click();
  await button(page, 'Activity log').click();
  await button(page, '中文').click();
  await expect(page.locator('.buzzer')).toContainText('已静音');
  await expect(page.locator('[data-event=ring]')).toHaveCount(1);
  await expect(page.locator('[data-event=quiet]')).toHaveCount(1);
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'true');
});

test('M3 independent controls in one scene select their own anchors, lights and histories', async ({ page }, info) => {
  const o = customerOrder('solo-2');
  o.language = 'en';
  const other = structuredClone(o.buttons[0]!);
  other.id = 'second';
  other.name = { en: 'Rear entrance request', zh: '后门区域下车' };
  other.door = 'D2';
  other.mount = 'wall';
  other.group = 'separate';
  const group = structuredClone(o.groups[0]!);
  group.id = other.group;
  group.name = other.name;
  group.clear = ['D2'];
  group.lights = [{ ...group.lights[0]!, id: 'second-beacon', channel: 'cane' }];
  o.buttons.push(other);
  o.groups.push(group);
  o.scenes[0]!.buttons.push('second');
  const path = info.outputPath('representatives.html');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), o));
  await page.goto(pathToFileURL(path).href);
  await scene(page, 'S01').click();
  await expect(page.locator('.device-pin')).toHaveCount(2);
  await page.locator('.device-pin[data-id=second]').click();
  await expect(page.locator('.passenger-key[data-id=second]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(key(page)).toHaveAttribute('data-light', 'green');
  await expect(page.locator('.passenger-key[data-id=second]')).toHaveAttribute('data-light', 'red');
  await expect(page.locator('[data-event=pressed]')).toHaveCount(1);
  await expect(page.locator('[data-event=pressed]')).toContainText('Rear entrance');
  await button(page, 'Top').click();
  await expect(page.locator('.device-pin[aria-pressed=true]')).toHaveAttribute('data-id', 'second');
  await page.locator('.camera-tools select').selectOption('D2');
  await key(page).press('Enter');
  await expect(page.locator('.camera-tools select')).toHaveValue('D1');
  await expect(page.locator('.device-pin[aria-pressed=true]')).toHaveAttribute('data-id', 'stop');
  await expect(page.locator('[data-event=pressed]')).toHaveCount(2);
});

test('M3 order switch identities stay distinct from ignition and sensor reason codes', async ({ page }, info) => {
  const order = customerOrder('solo-2');
  order.language = 'en';
  order.switches.push({ id: 'power', name: { en: 'Rail enable', zh: '扶手使能' }, kind: 'enable' },
    { id: 'sensor', name: { en: 'Door lock', zh: '锁门开关' }, kind: 'stroller' });
  order.groups[0]!.requires = [{ id: 'power', on: true }];
  order.doors[1]!.holds.push('sensor');
  const path = info.outputPath('distinct-switches.html');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path, assembleCustomer(await readFile('apps/player/dist/customer/template.html', 'utf8'), order));
  await page.goto(pathToFileURL(path).href);
  await scene(page, 'S01').click();
  await key(page).click();
  await expect(page.locator('[data-event=rejected]')).toContainText('Rail enable');
  await sw(page, 'Rail enable').click();
  await expect(sw(page, 'Ignition')).toHaveAttribute('aria-checked', 'true');
  await key(page).click();
  await expect(page.locator('.driver-lamp')).toHaveAttribute('data-lit', 'true');
  await sw(page, 'Door lock').click();
  await button(page, 'Simulate obstruction · Door 2').click();
  await expect(page.locator('.door-row[data-door=D2]')).toContainText('Door lock + Obstruction');
  await button(page, '中文').click();
  await expect(page.locator('[data-event=rejected]')).toContainText('扶手使能');
  await expect(page.locator('[data-event=held]').last()).toContainText('锁门开关、防夹阻挡');
});

test('M3 active language and camera state are distinguishable, also with two holds during enlargement', async ({ page }) => {
  await page.goto(file('index'));
  const colors = async (name: string) => button(page, name).evaluate(el => getComputedStyle(el).backgroundColor);
  expect(await colors('EN')).not.toBe(await colors('中文'));
  expect(await colors('3D')).not.toBe(await colors('Side'));
  await page.locator('.camera-tools select').selectOption('D2');
  await sw(page, 'Door 2').click();
  await sw(page, 'Stroller mode').click();
  await button(page, 'Simulate obstruction · Door 2').click();
  await button(page, 'Door requests').click();
  await scene(page, 'S06').click();
  await expect(page.locator('.response')).toContainText(/Held open · Stroller mode \+ Obstruction/);
  await button(page, 'Enlarge passenger buttons').click();
  await button(page, '中文').click();
  await expect(page.locator('.response')).toContainText('婴儿车模式、防夹阻挡');
  await button(page, '还原布局').click();
  await expect(page.locator('.camera-tools select')).toHaveValue('D2');
  await button(page, '解除防夹 · 2 号门').click();
  await expect(page.locator('.response')).toContainText('婴儿车模式');
});
