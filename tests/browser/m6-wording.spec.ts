import { expect, test, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { assembleCustomer, changeDoor, editSequence, editWording, encodeEngineering, moveMount, previewOrder } from '@cv/project';
import { flow, lampDuration, pressStop, silent, step } from '../../tools/m3-cases';
import { sample, verify } from '../studio/m5-orders';
import { studioResources } from '../../tools/resource-catalog';
import { button, click, label, open, readOrder } from './m4-workbench';
import { player } from './m5-workbench';

const row=(page:Page,key:string)=>page.locator('article[data-key="'+key+'"]');
const pack=async(p:ReturnType<typeof sample>)=>Buffer.from(await encodeEngineering(p,studioResources()));
function problem() {
  const p=sample();
  const f=flow(previewOrder(p),[step('first',pressStop,0,lampDuration('bell',1700)),step('again',pressStop,800,silent)]);
  f.initial.open=['D1'];
  return editSequence(p,f);
}

test('T1 preserves a draft, T2 finds the missing side, T3 locates a real step and reads a label back',async({page},info)=>{
  await page.setViewportSize({width:1550,height:1050});
  await open(page,await pack(problem()));
  await click(page,'流程编排');
  await click(page,'步骤文案 2');
  await page.getByRole('textbox',{name:'中文文案'}).fill('等 {delay} 毫秒后再按');
  await page.getByRole('textbox',{name:'英文文案'}).fill('');
  await click(page,'确认双语');
  await expect(page.getByRole('alert')).toContainText('缺英文');
  await click(page,'存为待核对');
  const saved=await readOrder(page);
  await open(page,saved.bytes);
  await click(page,'双语校对');
  await page.getByLabel('校对状态').selectOption({label:'缺译'});
  await expect(page.getByTestId('word-row')).toHaveCount(1);
  await row(page,'again#name').getByText('校对',{exact:true}).click();
  await page.getByRole('textbox',{name:'英文文案'}).fill('Press again after {delay} ms');
  await click(page,'确认双语');
  await page.getByLabel('校对状态').selectOption({label:'全部状态'});
  await label(page,'搜索文案').fill('Press again');
  await expect(row(page,'again#name')).toContainText('800 ms');
  await page.screenshot({path:info.outputPath('review.png')});
  await row(page,'again#name').getByText('原对象').click();
  await click(page,'客户预览 2');
  const guest=player(page);
  const text=guest.locator('[data-located=true]');
  await expect(text).toContainText('等 800 毫秒后再按');
  await guest.getByText('EN',{exact:true}).click();
  await expect(text).toContainText('Press again after 800 ms');
  await expect(guest.getByRole('button',{name:'Play demo'})).toBeEnabled();
  for(const [mode,name] of [['三栏','desktop'],['窄屏','phone'],['放大 150%','zoom']] as const) {
    await click(page,mode);
    await expect(text).toBeInViewport({ratio:.8});
    await expect.poll(()=>guest.locator('html').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true);
    await page.screenshot({path:info.outputPath(name+'.png')});
  }
  await click(page,'三栏');
  await guest.locator('[data-word="first-expect-0#name"]').click();
  await page.getByRole('button',{name:/反查 · 预期/}).click();
  await expect(page.getByRole('textbox',{name:'英文文案'})).toHaveValue('Check first');
  await click(page,'关闭T1 · 就地编辑');
  expect((await readOrder(page)).project.studio.wording).toHaveLength(1);
});

test('T2 flags the replacement panel and position, confirms a phrase and checks placement, accessible name and history',async({page})=>{
  const p=sample();
  const b=p.devices.buttons.find(b=>b.id==='out2')!;
  const m=p.vehicle.mounts.find(m=>m.id===b.mountId)!;
  const q=editWording(p,'out2#location',{zh:'{door} 号门 · {mount}',en:'Door {door} · {mount}'},'confirm');
  const r=editWording(q,'out2#name',{zh:'车外呼叫',en:'Exterior call'},'confirm');
  const door=changeDoor(r,'D2','swing-1','auto');
  await open(page,await pack(verify(moveMount(door,m.id,{...m,mount:'body',u:.12,height:960,leaf:null}))));
  await click(page,'双语校对');
  await page.getByLabel('校对状态').selectOption({label:'待核对'});
  await expect(page.getByTestId('word-row')).toHaveCount(2);
  await row(page,'out2#name').getByText('校对',{exact:true}).click();
  await expect(page.getByRole('textbox',{name:'英文文案'})).toHaveValue('Exterior call');
  await click(page,'确认双语');
  await row(page,'out2#location').getByText('校对',{exact:true}).click();
  await page.getByLabel('离线短语').selectOption('4');
  await click(page,'存为待核对');
  await row(page,'out2#location').getByText('校对',{exact:true}).click();
  await click(page,'确认双语');
  await page.getByLabel('校对状态').selectOption({label:'人工覆盖'});
  await row(page,'out2#location').getByText('T3 预览').click();
  const guest=player(page);
  await expect(guest.locator('[data-located=true]')).toContainText('车外车身');
  await guest.getByText('EN',{exact:true}).click();
  await expect(guest.locator('[data-located=true]')).toContainText('Door 2 · Exterior body');
  await guest.getByRole('button',{name:'Press Exterior call'}).click();
  await expect(guest.getByRole('log')).toContainText('Pressed · Exterior call');
  await guest.getByText('中文',{exact:true}).click();
  await expect(guest.getByRole('log')).toContainText('按下 · 车外呼叫');
  await expect(guest.locator('[data-event=pressed]')).toHaveCount(1);
  await guest.locator('[data-event=pressed]').click();
  await page.getByRole('button',{name:/反查 · 设备/}).click();
  await expect(page.getByRole('textbox',{name:'英文文案'})).toHaveValue('Exterior call');
});

test('T3 switches both ways during playback, pause, difference and timeout without advancing events or operations',async({page},info)=>{
  let p=problem();
  const f=flow(previewOrder(p),[step('unmet',pressStop,0,silent)],'timeout');
  f.steps[0]!.timing={kind:'wait',test:{kind:'door',id:'D2',phase:'open'},stableMs:0,limitMs:500};
  p=editSequence(p,f);
  p=editWording(p,'unmet#timeout',{zh:'超过 {limit} 毫秒',en:'Exceeded {limit} ms'},'confirm');
  p=editWording(p,'first-expect-0#difference',{zh:'持续时间偏离 {ms} 毫秒',en:'Duration differs from {ms} ms'},'confirm');
  p=editWording(p,'bell#feedback',{zh:'停车呼叫',en:'Passenger call'},'confirm');
  const html=assembleCustomer(await readFile('apps/player/dist/customer/template.html','utf8'),previewOrder(p));
  const file=info.outputPath('reviewed.html');
  await writeFile(file,html);
  const start=new Date('2026-01-01T10:00:00Z');
  await page.clock.install({time:start});
  await page.clock.pauseAt(new Date(+start+1000));
  await page.goto(pathToFileURL(file).href);
  await click(page,'EN');
  await click(page,'Play demo');
  async function unchanged(status:string) {
    const bar=page.locator('.transport');
    await expect(bar).toHaveAttribute('data-status',status);
    const t=await page.locator('.progress time').textContent();
    await click(page,'Activity log');
    const events=()=>page.getByRole('log').locator('[data-event]').evaluateAll(els=>els.map(el=>[el.getAttribute('data-event'),el.getAttribute('data-at')]));
    const baseline=await events();
    for(const name of ['中文','EN','中文','EN']) {
      await click(page,name);
      expect(await events()).toEqual(baseline);
      await expect(bar).toHaveAttribute('data-status',status);
      await expect(page.locator('.progress time')).toHaveText(t!);
    }
    await click(page,'Preset demonstrations');
  }
  await page.clock.fastForward(100);
  await unchanged('running');
  await expect(page.locator('[data-channel=bell]')).toContainText('Passenger call');
  await click(page,'Pause');
  await unchanged('paused');
  await click(page,'Resume');
  await page.clock.fastForward(1400);
  await unchanged('difference');
  await expect(page.locator('.comparison').first()).toContainText('Duration differs from 1700 ms');
  await expect(button(page,'Retry step')).toBeEnabled();
  await click(page,'Reset demo');
  await page.locator('.pick-flow select').selectOption('timeout');
  await click(page,'Play demo');
  await page.clock.fastForward(600);
  await unchanged('timeout');
  await expect(button(page,'Skip step')).toBeEnabled();
  await click(page,'Activity log');
  await expect(page.getByRole('log')).toContainText('Exceeded 500 ms');
  await expect(page.locator('[data-event=pressed]')).toHaveCount(0);
});

test('T3 locates the visible bilingual button name while keeping the map pin available for reverse lookup',async({page})=>{
  const p=editWording(sample(),'out2#name',{zh:'车外呼叫',en:'Exterior call'},'confirm');
  await open(page,await pack(p));
  await click(page,'双语校对');
  await label(page,'搜索文案').fill('Exterior call');
  await row(page,'out2#name').getByText('T3 预览').click();
  const guest=player(page);
  const text=guest.locator('[data-located=true]');
  await expect(text).toContainText('车外呼叫');
  await click(page,'窄屏');
  await expect(text).toBeInViewport({ratio:.8});
  await guest.getByText('EN',{exact:true}).click();
  await expect(text).toContainText('Exterior call');
  const pin=guest.locator('.device-pin[data-id="out2"]');
  await expect(pin).toHaveAttribute('data-word','out2#name');
  await pin.click();
  await expect(page.getByRole('button',{name:/反查 · 设备/})).toBeEnabled();
});
