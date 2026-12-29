import assert from 'node:assert/strict';
import type { Page } from '@playwright/test';
import { previewOrder } from '@cv/project';
import { click, label, readOrder, upload } from '../tests/browser/m4-workbench';

type Order = Awaited<ReturnType<typeof readOrder>>;
export const trialSwitch = '后门试验保持';
export const mechanisms = ['swing-1','slide-2','swing-2','slide-1'];

export async function fresh(page:Page,url:string,bytes?:Buffer) {
  await page.goto('about:blank');
  await page.goto(url);
  if (bytes) await upload(page,bytes);
}

async function confirm(page:Page) {
  await click(page,'来源核实');
  await click(page,'批量核实');
  await label(page,'核实依据').fill('M4 合成验车单 · 初态、门位、实装与功能已核对');
  await click(page,'确认所选');
}

export async function buildBase(page:Page,url:string) {
  await fresh(page,url);
  await click(page,'新建订单');
  await label(page,'新订单号').fill('DEMO-ARCH-001');
  await label(page,'单节三门').check();
  await click(page,'建立工程');
  await click(page,'设备与场景');
  await click(page,'添加设备');
  await label(page,'设备功能').selectOption('hold');
  await label(page,'设备中文名').fill(trialSwitch);
  await label(page,'设备英文名').fill('Rear hold sample');
  await label(page,'控制 3 号门').check();
  await click(page,'核对新增');
  await click(page,'确认变更');
  const id = await page.getByTestId('selected-id').innerText();
  await click(page,'设备 combo');
  await click(page,'单设备模板');
  await label(page,'模板版本').selectOption('2.0.0');
  await click(page,'核对模板变更');
  await click(page,'确认变更');
  await click(page,'订单与初态');
  await label(page,'初态 · '+trialSwitch).check();
  await label(page,'初态 · 乘客自助开门使能').check();
  await confirm(page);
  const base = await readOrder(page);
  assert.equal(base.status,'ready');
  const order = previewOrder(base.project);
  assert.equal(order.id,'DEMO-ARCH-001');
  assert.equal(order.layout,'solo-3');
  assert.deepEqual(order.initial,{power:true,on:[id,'enable'],open:[],obstructed:[]});
  assert.deepEqual(order.doors[2]!.holds,[id]);
  assert.equal(order.buttons.find(b=>b.id==='combo')?.face?.shape,'square');
  assert.equal(base.project.studio.profiles?.[0]?.template?.version,'2.0.0');
  return base;
}

export async function referenceBus(page:Page,url:string,base:Order) {
  await fresh(page,url,base.bytes);
  await click(page,'参考新建');
  await label(page,'新订单号').fill('DEMO-04');
  await click(page,'建立工程');
  await click(page,'车辆与门');
  await click(page,'更换车型');
  await label(page,'目标车型').selectOption('artic-4');
  await click(page,'采用建议');
  assert.equal(await label(page,'原 1 号门对应').inputValue(),'0');
  assert.equal(await label(page,'原 2 号门对应').inputValue(),'1');
  assert.equal(await label(page,'原 3 号门对应').inputValue(),'');
  // Author explicitly relocates the third door to the rear section.
  await label(page,'原 3 号门对应').selectOption('2');
  await click(page,'核对换型影响');
  await click(page,'确认变更');
  await confirm(page);
  const result = await readOrder(page);
  const p = result.project;
  assert.equal(result.status,'ready');
  assert.notEqual(p.manifest.id,base.project.manifest.id);
  assert.equal(p.studio.reference?.snapshot,base.project.manifest.snapshot);
  const next = previewOrder(p);
  assert.equal(next.layout,'artic-4');
  assert.equal(next.id,'DEMO-04');
  assert.deepEqual(next.doors.map(d=>d.kind),mechanisms);
  const hold = next.switches.find(s=>s.name.zh===trialSwitch)!;
  assert.ok(hold && hold.id!==base.project.order.initial.on[0]);
  assert.deepEqual(next.doors[2]!.holds,[hold.id]);
  assert.ok(next.initial.on.includes(hold.id));
  const combo = next.buttons.find(b=>b.symbol==='combo')!;
  assert.equal(combo.face?.shape,'square');
  for (const scene of ['S05','S13'])
    assert.deepEqual(next.scenes.find(s=>s.id===scene)?.buttons,[combo.id]);
  return result;
}

export async function inspectVehicle(page:Page,url:string,mixed:Order) {
  await fresh(page,url,mixed.bytes);
  await click(page,'打开工程');
  assert.ok(await label(page,'初态 · '+trialSwitch).isChecked());
  await click(page,'试演与反查');
  await click(page,'开始试演');
  await page.getByText('试演中',{exact:true}).waitFor();
  const player = page.frameLocator('iframe[title="正式播放器试演"]');
  const input = player.getByRole('switch',{name:trialSwitch,exact:true});
  assert.equal(await input.getAttribute('aria-checked'),'true');
  await input.click();
  assert.equal(await input.getAttribute('aria-checked'),'false');
  await click(page,'关闭试演');
  await click(page,'订单与初态');
  assert.ok(await label(page,'初态 · '+trialSwitch).isChecked());
  await click(page,'车辆与门');
  assert.equal(await page.locator('.fleet .gate-area').count(),4);
}
