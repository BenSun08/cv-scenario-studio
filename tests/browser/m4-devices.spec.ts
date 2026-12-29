import { expect, test } from '@playwright/test';
import { byId } from '@cv/core';
import { addDevice, createOrder, encodeEngineering, removeDevice, type AddDevice } from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { button, click, create, label, open, readOrder, device, selectedId } from './m4-workbench';

test('D1 and W1 both identify an existing rear representative before adding equipment, D2 locates the same device', async ({ page }) => {
  await create(page, '铰接四门');
  await click(page, '设备与场景');
  await click(page, '添加设备');
  await label(page, '设备功能').selectOption('pram');
  await label(page, '安装门区').selectOption('D3');
  await click(page, '复用 后厢婴儿车下车');
  await expect(page.getByRole('dialog')).toContainText('实装 1 → 2');
  await click(page, '确认变更');
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id','rear-pram');
  await click(page, '场景');
  await click(page, '配置 S12');
  await expect(page.getByText('后厢婴儿车下车 · 2 件')).toBeVisible();
  await click(page, '取消');
  await click(page, '撤销');
  await click(page, '车辆与门');
  await click(page, '侧视');
  await click(page, '3 号门添加设备');
  await label(page, '设备功能').selectOption('pram');
  await expect(label(page, '安装门区')).toHaveValue('D3');
  await click(page, '复用 后厢婴儿车下车');
  await click(page, '确认变更');
  await click(page, '门区');
  await label(page, '筛选门区').selectOption('D3');
  await label(page, '筛选内外').selectOption('inside');
  await device(page,'rear-pram').click();
  await click(page, '车身定位');
  await expect(page.locator('.fleet [data-id="rear-pram"]')).toHaveAttribute('aria-pressed','true');
  const { project } = await readOrder(page);
  expect(byId(project.devices.buttons,'rear-pram').quantity).toBe(2);
  expect(byId(project.scenarios.scenes,'S12').buttons).toEqual(['rear-pram']);
  expect(project.devices.buttons).toHaveLength(12);
});

test('D2 distinguishes installed quantities, unknown quantities and unconfirmed equipment after reopen', async ({ page }) => {
  await create(page, '铰接四门');
  const doors = page.locator('.door-summary button');
  const first = doors.filter({ hasText: '1 号门' });
  const second = doors.filter({ hasText: '2 号门' });
  await click(page, '设备与场景');
  await click(page, '门区');
  // Two records represent 12 ordinary and one priority button.
  expect.soft(await first.innerText()).toContain('车内 13 件');
  await device(page,'priority').click();
  await click(page, '核对实装');
  await label(page, '实装数量').fill('');
  await click(page, '应用实装');
  expect.soft(await first.innerText()).toContain('车内 12 件，另 1 项数量未知');
  await device(page,'stop').click();
  await click(page, '核对实装');
  await page.getByRole('dialog').getByLabel('设备有无').selectOption('unknown');
  await click(page, '应用实装');
  expect.soft(await page.locator('.installation').innerText()).toContain('记录数量 12');
  expect.soft(await first.innerText()).toContain('1 项实装待核实');
  expect.soft(await first.innerText()).not.toContain('车内 0 件');
  await device(page,'beam-D2').click();
  await click(page, '核对实装');
  await page.getByRole('dialog').getByLabel('设备有无').selectOption('unknown');
  await click(page, '应用实装');
  expect.soft(await second.innerText()).toContain('防夹待核实');
  const { bytes } = await readOrder(page);
  await open(page, bytes);
  await click(page, '设备与场景');
  await click(page, '门区');
  expect.soft(await first.innerText()).toContain('1 项数量未知，1 项实装待核实');
  expect.soft(await second.innerText()).toContain('防夹待核实');
  await device(page,'beam-D2').click();
  await click(page, '核对实装');
  await page.getByRole('dialog').getByLabel('设备有无').selectOption('absent');
  await click(page, '应用实装');
  await expect(second).toContainText('未配防夹');
  await click(page, '撤销');
  expect.soft(await second.innerText()).toContain('防夹待核实');
});

test('recognizes the shared boarding key before adding another S05 or S13 device', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  for (const service of ['chair-boarding', 'pram-boarding']) {
    await click(page, '添加设备');
    await label(page, '设备功能').selectOption(service);
    await label(page, '安装门区').selectOption('D2');
    await click(page, '查看组合键 上车辅助请求');
    await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id','combo');
  }
  await expect(button(page, '撤销')).toBeDisabled();
  const { project } = await readOrder(page);
  expect(byId(project.devices.buttons, 'combo').quantity).toBe(1);
  for (const code of ['S05','S13']) expect(byId(project.scenarios.scenes, code).buttons).toEqual(['combo']);
});

test('D1 offers the S02 combination artwork only on an indoor mount', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  await click(page, '添加设备');
  const service = label(page, '设备功能');
  await expect(service.locator('option[value="combo-alight"]')).toHaveCount(1);
  await service.selectOption('combo-alight');
  await expect(label(page, '挂点预设').locator('option')).toHaveText(['车内扶手','侧墙嵌装']);
  await label(page, '安装门区').selectOption('D2');
  await click(page, '核对新增');
  await click(page, '确认变更');
  const id = await selectedId(page);
  await click(page, '场景');
  await click(page, '配置 S02');
  await expect(page.locator('input[data-device-id="' + id + '"]')).toBeEnabled();
});

test('D1 recommends an eligible opening door, and D2 and W1 restrict functions to the chosen zone', async ({ page }) => {
  await create(page, '铰接四门');
  await click(page, '设备与场景');
  await click(page, '添加设备');
  const service = label(page, '设备功能');
  const area = label(page, '安装门区');
  const options = label(page, '挂点预设').locator('option');
  await service.selectOption('opening');
  await expect(area).toHaveValue('D2');
  await expect(area.locator('option:enabled')).toHaveCount(3);
  await area.selectOption('D4');
  await expect(options).toHaveText(['车内扶手','侧墙嵌装']);
  await click(page, '取消');
  await click(page, '门区');
  await label(page, '筛选门区').selectOption('D4');
  await label(page, '筛选内外').selectOption('outside');
  await click(page, '添加设备');
  await expect(area).toHaveValue('D4');
  await expect(service.locator('option[value=opening]:enabled')).toHaveCount(0);
  await area.selectOption('D3');
  await service.selectOption('opening');
  await expect(area).toHaveValue('D3');
  await expect(area.locator('option:enabled')).toHaveCount(2);
  await click(page, '取消');
  await click(page, '车辆与门');
  await click(page, '1 号门添加设备');
  await expect(area).toHaveValue('D1');
  await expect(service.locator('option[value=opening]:enabled')).toHaveCount(0);
  await click(page, '取消');
  await click(page, '设备与场景');
  await click(page, '添加设备');
  await service.selectOption('opening');
  await click(page, '核对新增');
  await click(page, '确认变更');
  const id = await selectedId(page);
  const { project } = await readOrder(page);
  const added = byId(project.devices.buttons, id);
  expect(byId(project.vehicle.mounts, added.mountId)).toMatchObject({ door: 'D2', mount: 'pole' });
});

test('D1 suggests an unused bilingual name after removing an earlier device, and locates explicit duplicates', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  const add = async () => {
    await click(page, '添加设备');
    const name = await label(page, '设备中文名').getAttribute('placeholder');
    const english = await label(page, '设备英文名').getAttribute('placeholder');
    await click(page, '核对新增');
    await click(page, '确认变更');
    return { id: await selectedId(page), name, english };
  };
  const first = await add();
  const second = await add();
  await device(page,first.id).click();
  await click(page, '移除设备');
  await click(page, '确认变更');
  await click(page, '添加设备');
  await expect(label(page, '设备中文名')).not.toHaveAttribute('placeholder', second.name!);
  await expect(label(page, '设备英文名')).not.toHaveAttribute('placeholder', second.english!);
  await label(page, '设备中文名').fill(second.name!);
  const duplicate = page.getByRole('dialog').locator('[data-device-id]');
  await expect(duplicate).toHaveAttribute('data-device-id',second.id);
  await expect(duplicate).toContainText(second.name!);
  expect(await duplicate.innerText()).not.toContain(second.id);
  await expect(button(page, '核对新增')).toBeDisabled();
  await page.getByRole('dialog').getByText(/项关联将保留/).click();
  await expect(page.getByRole('dialog').locator('.impact-list')).toContainText('输入关联');
  await click(page, '查看已有设备');
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id',second.id);
  const third = await add();
  const { project } = await readOrder(page);
  expect(third.id).not.toBe(second.id);
  expect(third.name).not.toBe(second.name);
  expect(project.devices.buttons.some(b => b.id === first.id)).toBe(false);
  expect(project.devices.buttons.filter(b => b.id === second.id || b.id === third.id)).toHaveLength(2);
});

test('independent hardware survives reopen, conflicts and removal always show effects before applying', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  await click(page, '添加设备');
  await label(page, '设备功能').selectOption('driver');
  await expect(page.getByRole('dialog')).toContainText('司机 STOP 通道唯一');
  await expect(button(page, '核对新增')).toBeDisabled();
  await click(page, '取消');
  await click(page, '添加设备');
  await label(page, '设备功能').selectOption('hold');
  await label(page, '设备中文名').fill('新增后门保持');
  await label(page, '设备英文名').fill('Rear hold');
  await label(page, '控制 3 号门').check();
  await click(page, '核对新增');
  await click(page, '确认变更');
  const id = await selectedId(page);
  await label(page, '检索设备').fill('新增后门');
  await expect(device(page,id)).toBeVisible();
  await click(page, '订单与初态');
  await label(page, '初态 · 新增后门保持').check();
  const { project, bytes } = await readOrder(page);
  expect(project.order.initial.on).toContain(id);
  expect(project.rules.policies.find(d => d.door === 'D3')!.holds).toContain(id);
  await open(page, bytes);
  await expect(label(page,'初态 · 新增后门保持')).toBeChecked();
  await click(page, '设备与场景');
  await device(page,id).click();
  await click(page, '移除设备');
  await expect(page.getByRole('dialog')).toContainText('门策略');
  await click(page, '取消');
  await expect(device(page,id)).toBeVisible();
  await click(page, '移除设备');
  await click(page, '确认变更');
  await expect(device(page,id)).toHaveCount(0);
  await expect(page.getByText(/项未决引用/)).toBeVisible();
  await click(page, '撤销');
  await expect(device(page,id)).toBeVisible();
});

test('moving a switch to a different door keeps the staged replacement for its neighbor',async({page})=>{
  const resources = studioResources();
  const base = createOrder({layout:'artic-4',language:'zh',number:'SCOPE'},resources);
  const add = (door:string,code:string): AddDevice => ({role:'switch',kind:'stroller',name:{zh:code,en:code},doors:[door]});
  const spare = addDevice(base,add('D1','SPARE'));
  const lost = addDevice(spare.project,add('D2','REMOVED'));
  const p = removeDevice(lost.project,lost.id);
  await open(page,Buffer.from(await encodeEngineering(p,resources)));
  await click(page,'来源核实');
  await label(page,'显示工程标识与路径').check();
  await click(page,'定位 '+lost.id);
  const target = label(page,'替换 '+lost.id);
  await target.selectOption(spare.id);
  await click(page,'设备与场景');
  await device(page,'stroller').click();
  await click(page,'设置作用门组');
  await label(page,'控制 2 号门').uncheck();
  await label(page,'控制 3 号门').check();
  await click(page,'核对范围');
  await expect(page.getByRole('dialog')).toContainText('变更作用门组');
  await click(page,'确认变更');
  await click(page,'来源核实');
  await label(page,'显示工程标识与路径').check();
  await click(page,'定位 '+lost.id);
  await expect(target).toHaveValue(spare.id);
  await expect(button(page,'保存工程')).toBeDisabled();
  await click(page,'重新关联');
  const { project } = await readOrder(page);
  expect(project.sources.pending).toEqual([]);
  expect(project.rules.policies.find(r=>r.door==='D2')!.holds).toEqual([spare.id]);
});

test('selects an independent button as one scene representative and keeps the other use of a shared position', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  await click(page, '添加设备');
  await label(page, '设备功能').selectOption('chair-boarding');
  await label(page, '安装门区').selectOption('D2');
  await label(page, '设备中文名').fill('新轮椅上车');
  await label(page, '设备英文名').fill('New boarding');
  await click(page, '核对新增');
  await click(page, '确认变更');
  const id = await selectedId(page);
  await click(page, '场景');
  await expect(button(page, '配置 S12')).toBeDisabled();
  await click(page, '配置 S05');
  await page.locator('input[data-device-id="combo"]').uncheck();
  await page.locator('input[data-device-id="' + id + '"]').check();
  await click(page, '核对场景');
  await click(page, '确认变更');
  const { project } = await readOrder(page);
  expect(byId(project.scenarios.scenes,'S05').buttons).toEqual([id]);
  expect(byId(project.scenarios.scenes,'S13').buttons).toEqual(['combo']);
});

test('restoring a preset skips another device occupying the first spot on the selected leaf', async ({ page }) => {
  await create(page, '铰接四门');
  await click(page, '设备与场景');
  for (const name of ['首个登车键', '另一个登车键']) {
    await click(page, '添加设备');
    await label(page, '设备功能').selectOption('chair-boarding');
    await label(page, '安装门区').selectOption('D1');
    await label(page, '挂点预设').selectOption('leaf');
    await label(page, '设备中文名').fill(name);
    await click(page, '核对新增');
    await click(page, '确认变更');
  }
  const key = await selectedId(page);
  await click(page, '车身定位');
  const x = label(page, '横向位置 %');
  const y = label(page, '离地高度 mm');
  const original = [await x.inputValue(), await y.inputValue()];
  await y.fill('1840');
  await click(page, '应用位置');
  await click(page, '确认变更');
  await click(page, '恢复挂点预设');
  expect([await x.inputValue(), await y.inputValue()]).toEqual(original);
  await click(page, '应用位置');
  await click(page, '确认变更');
  const { project } = await readOrder(page);
  const b = byId(project.devices.buttons, key);
  const saved = byId(project.vehicle.mounts, b.mountId);
  expect(saved).toMatchObject({ leaf:'D1-leaf-1', u:Number(original[0]) / 100, height:Number(original[1]) });
});

test('one representative follows leaf motion, body anchor stays put and dragging is bounded, staged and reversible', async ({ page }) => {
  await create(page);
  await click(page, '车辆与门');
  await click(page, '侧视');
  await click(page, '安装点 2 号门车外自助开门');
  await click(page, '门区特写');
  const leaf = page.locator('.fleet [data-id="out2"]');
  const body = page.locator('.fleet [data-id="combo"]');
  const position = async () => Promise.all([leaf,body].map(async item => Number(await item.getAttribute('data-anchor-x'))));
  const [closed, fixed] = await position();
  await label(page, '门扇行程').press('End');
  const [opened, still] = await position();
  expect(Math.abs(opened! - closed!)).toBeGreaterThan(.4);
  expect(still).toBe(fixed);
  const rect = (await leaf.boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.mouse.down();
  await page.mouse.move(rect.x + 280, rect.y - 300, { steps: 8 });
  await page.mouse.up();
  await expect(label(page, '横向位置 %')).toHaveValue('100');
  await expect(label(page, '离地高度 mm')).toHaveValue('2000');
  await expect(button(page,'保存工程')).toBeDisabled();
  await click(page, '应用位置');
  await click(page, '确认变更');
  await click(page, '俯视');
  await expect(leaf).toHaveAttribute('aria-pressed', 'true');
  await click(page, '恢复挂点预设');
  await click(page, '应用位置');
  await click(page, '确认变更');
  await expect(label(page,'离地高度 mm')).toHaveValue('1220');
  await click(page, '撤销');
  await expect(label(page,'离地高度 mm')).toHaveValue('2000');
  const { project } = await readOrder(page);
  expect(byId(project.vehicle.mounts,'mount-out2')).toMatchObject({ u: 1, height: 2000, leaf: 'D2-leaf-1' });
});

test('custom PNG becomes inert pixels. Materials remain internal when the visible style is reopened', async ({ page }) => {
  await create(page);
  await click(page, '设备与场景');
  await device(page,'combo').click();
  await click(page, '外观与工程属性');
  const form = page.getByRole('dialog');
  await label(page, '设备型号').fill('MODEL-INTERNAL');
  await label(page, '物料号').fill('PRIVATE-202');
  await label(page, '设备工程备注').fill('INTERNAL-ONLY-742');
  await label(page, '按键形状').selectOption('square');
  await label(page, '表面样式').selectOption('steel');
  const image = label(page, '导入 PNG 图案');
  await image.setInputFiles({ name: 'unsafe.png', mimeType: 'image/png', buffer: Buffer.from('<svg onload="throw Error()"/>') });
  await expect(form.getByRole('alert')).toContainText('PNG');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 24;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#2373fe'; c.fillRect(0,0,32,24);
    c.fillStyle = 'white'; c.fillRect(12,4,8,16);
    return canvas.toDataURL().split(',')[1]!;
  });
  await image.setInputFiles({ name: 'DEMO.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
  await expect(form.locator('canvas')).toHaveAttribute('width','32');
  await click(page, '核对属性');
  await click(page, '确认变更');
  const { project, bytes } = await readOrder(page);
  expect(project.assets.icons).toHaveLength(1);
  expect(byId(project.devices.buttons,'combo').material).toBe('PRIVATE-202');
  await open(page, bytes);
  await click(page, '设备与场景');
  await device(page,'combo').click();
  await expect(page.locator('.device-detail canvas')).toHaveAttribute('height','24');
  await click(page, '外观与工程属性');
  await expect(label(page,'设备工程备注')).toHaveValue('INTERNAL-ONLY-742');
  await expect(label(page,'按键形状')).toHaveValue('square');
  const pattern = label(page, '按键图案');
  await pattern.selectOption('stripe');
  await expect(form.locator('canvas')).toHaveCount(0);
  // The original PNG may not be available on the receiving computer.
  await expect(pattern.locator('option[value="custom"]')).toHaveCount(1);
  await pattern.selectOption('custom');
  await expect(form.locator('canvas')).toHaveAttribute('width','32');
  await click(page, '取消');
  await click(page, '车身定位');
  await expect(page.locator('.fleet [data-id="combo"] canvas')).toHaveAttribute('width','32');
});

test('M4 appearance sample uses the actual passenger pictograms, lets engineers clear an optional part code and validates dimensions', async ({ page }) => {
  await create(page, '铰接四门');
  await click(page, '设备与场景');
  await device(page,'combo').click();
  await click(page, '外观与工程属性');
  const form = page.getByRole('dialog');
  await expect(form.locator('.physical-preview svg')).toHaveCount(2, { timeout: 1200 });
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2049; canvas.height = 1;
    return canvas.toDataURL().split(',')[1]!;
  });
  await label(page, '导入 PNG 图案').setInputFiles({ name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
  await expect(form.getByRole('alert')).toContainText('2048');
  await label(page,'物料号').clear();
  await label(page,'按键形状').selectOption('wide');
  await label(page,'按键图案').selectOption('ring');
  await label(page,'按键颜色').fill('#ffffff');
  await click(page,'核对属性');
  await click(page,'确认变更');
  await expect(page.locator('.device-detail .device-face')).toHaveAttribute('data-shape','wide');
  await expect(page.locator('.device-detail .device-face')).toHaveCSS('color','rgb(16, 36, 55)');
  await click(page, '车身定位');
  await expect(page.locator('.fleet [data-id="combo"] .device-face svg')).toHaveCount(2);
  const {project} = await readOrder(page);
  expect(byId(project.devices.buttons,'combo').material).toBe('未填写');
});

test('the existing close-up locates a device selected in the equipment list', async ({ page }) => {
  await create(page, '铰接四门');
  await click(page, '车辆与门');
  await click(page, '侧视');
  await label(page, '镜头定位').selectOption('D2');
  await click(page, '设备与场景');
  await device(page,'rear-pram').click();
  await click(page, '车身定位');
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id','rear-pram');
  await expect(label(page, '镜头定位')).toHaveValue('D3');
  await expect(page.locator('.fleet [data-id="rear-pram"]')).toHaveAttribute('aria-pressed', 'true');
});

test('device markers leave door names and add controls accessible in compact and full views', async ({page}) => {
  await create(page,'铰接四门');
  await click(page,'车辆与门');
  const pins = page.locator('.editor-pins .device-pin');
  await expect(pins).toHaveCount(12);
  for (const width of [1366,980,390]) {
    await page.setViewportSize({width,height:768});
    for (const view of ['3D','侧视','俯视']) {
      if (view==='3D' && !await button(page,view).isEnabled()) continue;
      await click(page,view);
      await expect.poll(()=>pins.evaluateAll(elements=>{
        const controls = [...document.querySelectorAll('.gate-area span, .door-add')].map(e=>e.getBoundingClientRect());
        return elements.filter(el=>{
          const a = el.getBoundingClientRect();
          return controls.some(b=>Math.min(a.right,b.right) > Math.max(a.left,b.left) &&
            Math.min(a.bottom,b.bottom) > Math.max(a.top,b.top));
        }).map(el=>el.getAttribute('data-id'));
      })).toEqual([]);
    }
  }
  await click(page,'2 号门添加设备');
  await expect(label(page,'安装门区')).toHaveValue('D2');
});
