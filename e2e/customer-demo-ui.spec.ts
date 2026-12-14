import { expect, type Page } from '@playwright/test';
import { activations, idle } from '../tests/fixtures/m1-expectations';
import { button, click, demoUrl, test } from './demo';

const passengers = {
  Normal: '普通乘客 / Normal', Wheelchair: '轮椅 / Wheelchair',
  Stroller: '婴儿车 / Stroller', PriorityArea: '优先区 / Priority Area',
};
const label = { alighting: '下车', boarding: '上车' };
const types = ['INPUT_NORMAL_REQUEST', 'INPUT_WHEELCHAIR_REQUEST', 'INPUT_STROLLER_REQUEST', 'INPUT_PRIORITY_AREA_REQUEST'];
const outputIds = ['STOP_LAMP', 'BUZZER', 'CLUSTER_INDICATION', 'DRIVER_ALERT'];
const idleValues = Object.values(idle);
const fnReset = '功能复位 Functional Reset';
const demoReset = '演示复位 Demo Reset';
const controls = (page: Page) => page.locator('.directions button');

async function checkMembership(page: Page, count: number) {
  const installed = Array.from({ length: count }, (_, index) => 'DOOR_' + (index + 1));
  await expect(page.locator('tbody th')).toHaveText([...types, ...installed, ...outputIds]);
  await expect(page.locator('.doors button')).toHaveCount(count);
  await expect(page.locator('.kinds button')).toHaveCount(4);
  await expect(page.locator('body')).not.toContainText(/自助开门|车门使能|self.service|stroller\s*(on|off)/i);
}

for (const row of activations) {
  test('solo-3 ' + row.id + ' ' + row.direction, async ({ page }) => {
    const passenger = passengers[row.requestKind];
    const name = passenger + ' ' + label[row.direction];
    const order = 'Order ' + row.orderId.slice(-1).toUpperCase();
    await page.goto(demoUrl);
    await expect(button(page, '单节三门')).toHaveAttribute('aria-pressed', 'true');
    await click(page, order);
    await checkMembership(page, 3);
    await expect(page.locator('.lifecycle')).toHaveText('READY');
    await expect(controls(page)).toBeDisabled();
    await click(page, passenger);
    await expect(page.locator('.lifecycle')).toHaveText('SELECTED');
    await expect(page.locator('.instruments b')).toHaveText(idleValues);
    await expect(page.locator('tbody td')).toHaveText([
      'OFF', 'OFF', 'OFF', 'OFF', 'CLOSED', 'CLOSED', 'CLOSED', ...idleValues,
    ]);
    await expect(controls(page)).toHaveText(row.directions.map(d => label[d]));
    if (row.directions.length === 1) {
      await expect(button(page, passenger + ' 上车')).toHaveCount(0);
      const offset = await controls(page).evaluate(el => {
        const r = el.getBoundingClientRect(), parent = el.parentElement!.getBoundingClientRect();
        return Math.abs(r.left + r.right - parent.left - parent.right) / 2;
      });
      expect(offset).toBeLessThan(1);
    }
    const selected = await page.locator('ol li').allTextContents();
    await click(page, passenger);
    expect(await page.locator('ol li').allTextContents()).toEqual(selected);
    await click(page, name);
    const cn = passenger.split(' / ')[0]!;
    await expect(page.locator('.instruments b')).toHaveText(['ON', 'ON',
      order === 'Order A' ? 'NONE' : cn, order === 'Order C' ? cn + '请求' : 'NONE']);
    await expect(page.locator('tbody td')).toHaveText([
      ...types.map(id => id === row.triggerSignalId ? 'ON' : 'OFF'),
      'CLOSED', 'CLOSED', 'CLOSED', ...Object.values(row.closedOutputs),
    ]);
    await expect(page.locator('.lifecycle')).toHaveText('ACTIVE');
    await expect(page.locator('.action-row')).toContainText(cn + label[row.direction] + '已激活');
    await expect(button(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.directions button:enabled')).toHaveCount(0);
    await expect(page.locator('li[title="REQUEST_ACTIVATED"]')).toContainText('激活 · ' + passenger + ' · ' + label[row.direction]);
    const active = await page.locator('ol li').allTextContents();
    await click(page, passenger);
    expect(await page.locator('ol li').allTextContents()).toEqual(active);
    await click(page, fnReset);
    await expect(page.locator('.lifecycle')).toHaveText('SELECTED');
    await expect(page.locator('.instruments b')).toHaveText(idleValues);
    await expect(page.locator('li[title="FUNCTION_RESET"]')).toHaveCount(1);
  });
}

const layouts = [['单节两门', 2], ['单节三门', 3], ['两节三门', 3], ['两节四门', 4]] as const;
for (const [layout, count] of layouts) {
  test('Order C Wheelchair reactive sequence on ' + layout, async ({ page }) => {
    await page.goto(demoUrl);
    await click(page, layout);
    await click(page, 'Order C');
    await click(page, demoReset);
    await checkMembership(page, count);
    const output = page.locator('.instruments b');
    const on = ['ON', 'ON', '轮椅', '轮椅请求'];
    await click(page, passengers.Wheelchair);
    await click(page, passengers.Wheelchair + ' 下车');
    await expect(output).toHaveText(on);
    await click(page, '2 门');
    await expect(output).toHaveText(['ON', 'OFF', '轮椅', 'NONE']);
    await expect(page.locator('.action-row')).toContainText('轮椅下车已激活');
    await click(page, '2 门');
    await expect(output).toHaveText(on);
    await expect(page.locator('.audio-status')).toContainText('Available');
    for (let i = 1; i <= count; i++) if (i !== 2) await click(page, i + ' 门');
    await expect(output).toHaveText(['ON', 'OFF', '轮椅', '轮椅请求']);
    const timeout = page.locator('li[title="BUZZER_TIMEOUT"] time');
    await expect(timeout).toHaveCount(1);
    const closed = page.locator('li').filter({ hasText: 'DOOR_2 · CLOSED' }).locator('time');
    const seconds = async (locator: typeof timeout) => parseFloat(await locator.innerText());
    const interval = (await seconds(timeout)) - (await seconds(closed));
    expect(interval).toBeGreaterThanOrEqual(1.49);
    expect(interval).toBeLessThan(2.25);
    await expect(page.locator('ol li').first()).toContainText('Buzzer · ON → OFF');
    await click(page, fnReset);
    await expect(page.locator('.lifecycle')).toHaveText('SELECTED');
    await expect(output).toHaveText(idleValues);
    await expect(page.locator('.doors button[aria-pressed=true]')).toHaveCount(count - 1);
    await click(page, demoReset);
    await expect(page.locator('.lifecycle')).toHaveText('READY');
    await expect(page.locator('.doors button[aria-pressed=true]')).toHaveCount(0);
    await expect(button(page, layout)).toHaveAttribute('aria-pressed', 'true');
    await expect(button(page, 'Order C')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('ol li')).toHaveCount(1);
    await expect(page.locator('ol li')).toContainText('#001');
  });
}
