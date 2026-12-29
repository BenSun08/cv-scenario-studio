import { expect, test, type Page } from '@playwright/test';
import {
  addDevice, changeLayout, createOrder, encodeEngineering, referenceOrder, setInstallation, type StudioProject,
} from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { button, click, create, label, open, readOrder, upload, url } from './m4-workbench';

const resources = studioResources();
const base = () => createOrder({ number:'FIRST', layout:'solo-3', language:'zh' },resources);
const reference = () => referenceOrder(base(),'NEXT');
const load = async (page:Page,p:StudioProject) => open(page,Buffer.from(await encodeEngineering(p,resources)));
const opaque = /[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|稳定身份|Error:|\.json#/i;
const inputs = (page:Page) => page.locator('.initial-grid > div').filter({hasText:'防夹输入'});

test('unmapped doors explain missing inputs without silently reinstalling the old sensors', async ({page}) => {
  const p = changeLayout(reference(),'solo-2',[]);
  await load(page,p);
  const panel = inputs(page);
  expect((await panel.innerText()).match(/未配置/g)).toHaveLength(2);
  await expect(panel.locator('input')).toHaveCount(0);
  await click(page,'为 2 号门添加防夹传感器');
  await expect(label(page,'设备功能')).toHaveValue('sensor');
  await expect(label(page,'安装门区')).toHaveValue(p.vehicle.doors[1]!.id);
  await click(page,'取消');
  await click(page,'订单与初态');
  await expect(panel.locator('input')).toHaveCount(0);
  const {project} = await readOrder(page);
  expect(project.devices.sensors).toEqual(p.devices.sensors);
  expect(project.sources.pending).toEqual(p.sources.pending);
});

test('adding a missing sensor targets one door, preserves other inputs and survives reopen', async ({page}) => {
  await create(page);
  await label(page,'初态 · 2 号门防夹').check();
  await click(page,'为 1 号门添加防夹传感器');
  await click(page,'核对新增');
  await click(page,'确认变更');
  await click(page,'订单与初态');
  const first = label(page,'初态 · 1 号门防夹');
  await expect(first).not.toBeChecked();
  await expect(label(page,'初态 · 2 号门防夹')).toBeChecked();
  await click(page,'撤销');
  await expect(first).toHaveCount(0);
  await click(page,'重做');
  await first.check();
  const {project,bytes} = await readOrder(page);
  expect(project.order.initial.obstructed).toEqual(['D2','D1']);
  expect(project.devices.sensors.filter(s=>s.door==='D1')).toHaveLength(1);
  await open(page,bytes);
  await expect(first).toBeChecked();
});

test('unconfirmed, absent and unconfigured hardware are distinct and link to the right device', async ({page}) => {
  const p = setInstallation(setInstallation(base(),'beam-D2','unknown'),'beam-D3','absent');
  await load(page,p);
  const panel = inputs(page);
  const text = await panel.innerText();
  expect(text).not.toContain('未装或待核实');
  expect(text).toMatch(/1 号门\s*未配置/);
  expect(text).toMatch(/2 号门\s*待核实/);
  expect(text).toMatch(/3 号门\s*未配备/);
  await expect(panel.locator('input:enabled')).toHaveCount(0);
  await click(page,'核对 2 号门防夹传感器');
  await expect(page.locator('.device-detail')).toContainText('实装未知');
  await click(page,'订单与初态');
  await click(page,'核对 3 号门防夹传感器');
  await expect(page.locator('.device-detail')).toContainText('未配备');
});

test('a reference uses readable labels, including repeated channels, with exact identity for navigation', async ({page}) => {
  const p = referenceOrder(addDevice(base(),{role:'indicator',icon:'chair'}).project,'NEXT');
  const channels = p.devices.channels.filter(c=>c.icon==='chair');
  expect(channels).toHaveLength(2);
  await load(page,p);
  for (const [index,channel] of channels.entries()) {
    await click(page,'试演与反查');
    await label(page,'反馈设备').selectOption(channel.id);
    const title = '轮椅 ' + (index+1);
    await expect(page.locator('option:checked')).toHaveText(title);
    expect(await page.locator('.working-order').innerText()).not.toMatch(opaque);
    await click(page,'查看设备 · ' + title);
    await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id',channel.id);
    await expect(page.locator('.device-detail')).toContainText(title);
    await expect(button(page,'设备 ' + title)).toHaveAttribute('aria-pressed','true');
    expect(await page.locator('.working-order').innerText()).not.toMatch(opaque);
  }
});

for (const trial of ['试演初态','开始试演']) {
  test(trial + ' explains pending sources and routes to review without leaking storage paths',async ({page})=>{
    const p=reference();
    await load(page,p);
    if(trial==='开始试演') await click(page,'试演与反查');
    await click(page,trial);
    const alert=page.getByRole('alert');
    expect(await alert.innerText()).not.toMatch(opaque);
    await expect(alert).toContainText(p.sources.records.filter(r=>r.state==='pending').length+' 项来源待核实');
    await expect(page.locator('iframe')).toHaveCount(0);
    await click(page,'去核实来源');
    await expect(button(page,'来源核实')).toHaveAttribute('aria-pressed','true');
    await click(page,'批量核实');
    await label(page,'核实依据').fill('合成清单逐项确认');
    await click(page,'确认所选');
    await click(page,'订单与初态');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await click(page,'试演初态');
    await expect(page.getByText('试演中 · 订单初态',{exact:true})).toBeVisible();
  });
}

test('library, source list and confirmation keep technical details available on demand',async ({page})=>{
  const p = reference();
  await page.goto(url);
  await upload(page,Buffer.from(await encodeEngineering(p,resources)));
  await expect(button(page,'打开工程')).toBeEnabled();
  expect(await page.locator('.order-issue').first().innerText()).not.toMatch(opaque);
  await click(page,'打开工程');
  await click(page,'试演初态');
  await click(page,'去核实来源');
  const list = page.locator('.source-grid');
  expect(await list.innerText()).not.toMatch(opaque);
  const search = label(page,'检索来源');
  await search.fill('2 号门防夹传感器');
  const sensor = p.devices.sensors.find(s=>s.door===p.vehicle.doors[1]!.id)!;
  const source = p.sources.records.find(s=>s.owner===sensor.id && !s.field)!;
  await page.locator('.source-item').first().click();
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id',sensor.id);
  const reveal = label(page,'显示工程标识与路径');
  await reveal.check();
  const card = page.locator('.record-block').first();
  for (const value of [source.current,source.locator,source.version,sensor.id]) await expect(card).toContainText(value);
  await reveal.uncheck();
  expect(await list.innerText()).not.toMatch(opaque);
  await click(page,'批量核实');
  const dialog = page.getByRole('dialog');
  expect(await dialog.innerText()).not.toMatch(opaque);
  await expect(dialog).toContainText('2 号门防夹传感器');
  await dialog.getByLabel('显示工程标识与路径').check();
  await expect(dialog).toContainText(source.locator);
});

test('a blocked trial leads to the correct installation, with different guidance for absence and uncertainty',async ({page})=>{
  for (const status of ['unknown','absent'] as const) {
    const p=setInstallation(base(),'beam-D2',status);
    await load(page,p);
    await click(page,'试演初态');
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('2 号门防夹传感器');
    await expect(alert).toContainText(status === 'unknown' ? '待核实' : '未配备');
    await click(page,'查看设备');
    await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id','beam-D2');
    await expect(button(page,'核对实装')).toBeVisible();
  }
});

test('unmapped mounts route to an actionable missing link, with exact engineering identity available',async ({page})=>{
  const p=changeLayout(reference(),'solo-2',[]);
  const first=p.sources.pending[0]!;
  await load(page,p);
  await click(page,'试演初态');
  const alert = page.getByRole('alert');
  expect(await alert.innerText()).not.toMatch(opaque);
  await click(page,'处理未决引用');
  await expect(page.getByTestId('selected-id')).toHaveAttribute('data-id',first.owner);
  const issues = page.locator('.issue-list');
  await expect(issues).toContainText('安装点');
  expect(await issues.innerText()).not.toMatch(opaque);
  const select = issues.locator('select').first();
  const target = p.vehicle.doors[1]!.id;
  await select.selectOption(target);
  await expect(issues.locator('output')).toHaveText('2 号门 · ' + target);
  await label(page,'显示工程标识与路径').check();
  await expect(select).toHaveValue(target);
  await expect(issues).toContainText(first.target);
  await expect(issues).toContainText(first.owner+first.field);
});


test('a change to a reference previews named impacts and retains searchable original targets',async ({page})=>{
  const p=reference();
  const door=p.vehicle.doors[0]!.id;
  await load(page,p);
  await click(page,'车辆与门');
  await click(page,'更换车型');
  await label(page,'目标车型').selectOption('solo-2');
  await click(page,'核对换型影响');
  const sheet=page.getByRole('dialog');
  expect(await sheet.innerText()).not.toMatch(opaque);
  await expect(sheet.locator('.impact-issues')).toContainText('安装点');
  await label(page,'筛选影响清单').fill(door);
  const links=sheet.locator('.impact-list');
  await expect(links).toContainText('安装点');
  await sheet.getByLabel('显示工程标识与路径').check();
  await expect(links).toContainText(door);
  await expect(sheet.locator('.impact-issues')).toContainText(door);
  await click(page,'取消');
  const {project}=await readOrder(page);
  expect(project.vehicle).toEqual(p.vehicle);
  expect(project.sources).toEqual(p.sources);
});

test('a note that happens to equal a device identifier stays literal in source review',async ({page})=>{
  const p=createOrder({number:'MATCH',language:'zh',layout:'solo-3'},resources);
  const owner=p.order.id;
  const value=p.devices.switches[0]!.id;
  p.sources.records.push({id:'note-source',owner,field:'/note',current:'order.json#/note',
    origin:'manual',version:'A',locator:'internal-spec/35',reference:p.order.note,checkedValue:p.order.note,
    overridden:false,state:'verified',note:'已核对'});
  await load(page,p);
  await page.getByLabel('工程备注').fill(value);
  await click(page,'应用备注');
  await click(page,'来源核实');
  const row=page.locator('.record-block').filter({hasText:'internal-spec/35'});
  await expect(row.locator('dt').filter({hasText:'当前值'}).locator('+ dd')).toHaveText(value+' · 已覆盖');
});
