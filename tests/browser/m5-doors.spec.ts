import { expect, test, type Page } from '@playwright/test';
import { button, click, create, device, label, open, readOrder } from './m4-workbench';
import { verifySources } from './m5-workbench';

async function edit(page:Page,door:number,source:string) {
  await click(page,'车门控制');
  await click(page,'编辑 '+door+' 号门'+source);
}
async function accept(page:Page) {
  await click(page,'核对门控');
  await click(page,'确认变更');
  await verifySources(page);
}
async function begin(page:Page) {
  await click(page,'事件回放');
  await click(page,'以订单初态开始');
  await click(page,'G3 实时门控');
}
async function input(page:Page,kind:string,id='',ms=0,on=true) {
  await label(page,'输入类型').selectOption(kind);
  if (id) await label(page,'操作对象').selectOption(id);
  if (!['wait','press','clear'].includes(kind)) await label(page,'目标状态').selectOption(on?'on':'off');
  await label(page,'经过时间（毫秒）').fill(String(ms));
  await click(page,'执行输入');
}
const door = (page:Page,n:number)=>page.getByTestId('live-D'+n);

test('M5-15 shows opening sources, closing methods and readable review fields before exposing paths',async({page})=>{
  await create(page);
  await edit(page,2,'车外');
  await label(page,'关门延时（毫秒）').fill('4100');
  await click(page,'运动与防夹');
  await label(page,'开门运动（毫秒）').fill('1700');
  await click(page,'核对门控');
  const dialog=page.getByRole('dialog');
  await expect.soft(dialog.getByRole('heading',{name:/^2 号门 ·/})).toHaveText(
    '2 号门 · 手动开门 → 手动关闭 / 车内开门 → 7000 ms 后关闭 / 车外开门 → 4100 ms 后关闭');
  await click(page,'确认变更');
  await click(page,'来源核实');
  await click(page,'批量核实');
  await expect(dialog).toHaveAccessibleName('批量核实');
  await expect.soft(dialog).toContainText('2 号门 · 门策略 · 开门运动（毫秒）');
  await expect.soft(dialog).not.toContainText('openingMs');
  await dialog.getByRole('checkbox',{name:'显示工程标识与路径'}).check();
  await expect(dialog).toContainText('/openingMs');
  await click(page,'取消');
  await expect(button(page,'批量核实')).toBeVisible();
});

test('G1 / TEST-005 permission at 3 s opens only a remembered request, then G1 changes replay from the same starting point',async({page})=>{
  await create(page);
  await begin(page);
  await input(page,'press','out2');
  await input(page,'press','out3');
  await expect(page.getByTestId('live-requests')).toContainText('8000 ms');
  await input(page,'switch','enable',3000);
  await expect(door(page,2)).toContainText('全关');
  await expect(door(page,3)).toContainText('开门中');
  await edit(page,2,'车外');
  await label(page,'许可不足时').selectOption('timed');
  await label(page,'记忆时长（毫秒）').fill('8000');
  await label(page,'重按刷新 · 2 号门车外自助开门').check();
  await click(page,'运动与防夹');
  await label(page,'开门运动（毫秒）').fill('1200');
  await label(page,'关门运动（毫秒）').fill('1800');
  await accept(page);
  await click(page,'事件回放');
  await expect(page.getByTestId('stale-path')).toBeVisible();
  await click(page,'从同一初态重放');
  await expect(door(page,2)).toContainText('开门中');
  await input(page,'wait','',1200);
  await expect(door(page,2)).toContainText('全开');
  await expect(door(page,3)).toContainText('开门中');
  const {bytes,project}=await readOrder(page);
  expect(project.rules.policies[1]).toMatchObject({openingMs:1200,closingMs:1800,outside:{memory:8000},inside:{memory:0}});
  await open(page,bytes);
  await edit(page,2,'车外');
  await expect(label(page,'许可不足时')).toHaveValue('timed');
  await expect(label(page,'重按刷新 · 2 号门车外自助开门')).toBeChecked();
  await label(page,'许可不足时').selectOption('until-cancel');
  await accept(page);
  await begin(page);
  await input(page,'press','out2');
  await input(page,'wait','',12000);
  await expect(page.getByTestId('live-requests')).toContainText('保留到取消');
  await input(page,'clear');
  await input(page,'switch','enable');
  await expect(door(page,2)).toContainText('全关');
});

test('G2 guards missing sensors and turns all three sources manual in one reversible transaction from either entry',async({page})=>{
  await create(page);
  await edit(page,1,'车外');
  await expect(label(page,'关门方式')).toBeDisabled();
  await click(page,'取消');
  await click(page,'编辑 2 号门手动');
  await label(page,'关门方式').selectOption('timed');
  await label(page,'关门延时（毫秒）').fill('1800');
  await accept(page);
  await click(page,'车门控制');
  await click(page,'选择门控 2 号门');
  await click(page,'取消防夹传感器');
  await expect(page.getByRole('dialog')).toContainText('手动、车内、车外');
  await click(page,'取消');
  await expect(button(page,'取消防夹传感器')).toBeVisible();
  await click(page,'取消防夹传感器');
  await click(page,'确认变更');
  const row=page.getByTestId('strategy-D2');
  await expect(row).toContainText('未配防夹');
  await expect(row.getByText('A 手动',{exact:true})).toHaveCount(3);
  await click(page,'撤销');
  await expect(row).toContainText('1800 ms');
  await expect(row).toContainText('7000 ms');
  await expect(row).toContainText('5000 ms');
  await click(page,'设备与场景');
  await device(page,'beam-D2').click();
  await click(page,'移除设备');
  await expect(page.getByRole('dialog')).toContainText('手动、车内、车外');
  await click(page,'确认变更');
  await verifySources(page);
  await begin(page);
  await input(page,'door','D2');
  await input(page,'wait','',10000);
  await expect(door(page,2)).toContainText('手动关闭');
  await label(page,'输入类型').selectOption('sensor');
  await expect(label(page,'操作对象').locator('option[value=D2]')).toHaveCount(0);
});

test('G2/G3 TEST-006 shows all holds, independently cancels timers and reopens from the current position',async({page})=>{
  await create(page);
  await edit(page,2,'车外');
  await label(page,'关门方式').selectOption('conditional');
  await click(page,'核对门控');
  await expect(page.getByRole('alert')).toContainText('附加条件');
  await label(page,'关门条件 · 乘客自助开门使能').selectOption('on');
  await click(page,'核对门控');
  await expect(page.getByRole('dialog')).toContainText('车外开门 → 条件满足后延时 5000 ms 关闭');
  await click(page,'确认变更');
  await verifySources(page);
  await begin(page);
  await input(page,'switch','enable');
  await input(page,'press','out2');
  await input(page,'press','out3');
  await input(page,'switch','stroller',3400);
  await expect(door(page,2)).toContainText('婴儿车');
  await expect(door(page,3)).toContainText('剩余 3000 ms');
  await label(page,'按条件查看门组').selectOption('stroller');
  await expect(door(page,3)).toHaveCount(0);
  await input(page,'sensor','D2',6000);
  const holds=door(page,2).getByTestId('holds');
  await expect(holds).toContainText('防夹');
  await expect(holds).toContainText('婴儿车');
  await input(page,'switch','stroller',2000,false);
  await expect(holds).toContainText('防夹');
  await expect(holds).not.toContainText('婴儿车');
  await input(page,'sensor','D2',2000,false);
  await expect(door(page,2)).toContainText('剩余 5000 ms');
  await input(page,'wait','',5000);
  await expect(door(page,2)).toContainText('关门中');
  await input(page,'sensor','D2',500);
  await expect(door(page,2)).toContainText('保护重开');
  await expect(door(page,2)).toContainText('83.3%');
  await click(page,'L3 实际路径');
  const events=page.getByTestId('path-events').locator('[data-kind=closing]');
  await expect(events).toHaveCount(2);
  await expect(events.nth(0)).toHaveAttribute('data-at','6400');
  await expect(events.nth(1)).toHaveAttribute('data-at','18400');
});

test('G2/G3 TEST-007 differentiates control and last operation through takeover and moving protection',async({page})=>{
  await create(page);
  await edit(page,2,'车内');
  await click(page,'来源接管');
  await label(page,'允许 手动 → 车内').check();
  await click(page,'运动与防夹');
  await label(page,'关门前检查').uncheck();
  await accept(page);
  await begin(page);
  await input(page,'door','D2');
  await input(page,'switch','enable',1800);
  await input(page,'press','in2');
  await expect(door(page,2)).toContainText('控制来源 · 车内');
  await expect(door(page,2)).toContainText('剩余 7000 ms');
  await input(page,'door','D2',500,false);
  await input(page,'sensor','D2',300);
  await expect(door(page,2)).toContainText('最近操作 · 手动');
  await expect(door(page,2)).toContainText('控制来源 · 车内');
  await expect(door(page,2)).toContainText('保护重开');
  await input(page,'sensor','D2',400,false);
  await expect(door(page,2)).toContainText('剩余 7000 ms');
});

test('G3 TEST-008 configures power overrides, compares before/after, then resets one object and replays',async({page})=>{
  await create(page);
  await click(page,'车门控制');
  await click(page,'断电保持');
  await label(page,'保留类别').selectOption('waiting');
  await label(page,'保留对象').selectOption('open-out2');
  await click(page,'添加保留');
  await expect(page.getByRole('alert')).toContainText('记忆');
  await label(page,'保留对象').selectOption('open-out3');
  await label(page,'断电时钟').selectOption('freeze');
  await label(page,'再上电动作').selectOption('check');
  await click(page,'添加保留');
  await click(page,'核对断电策略');
  await click(page,'确认变更');
  await verifySources(page);
  await begin(page);
  await input(page,'press','out3');
  await input(page,'power','',3000,false);
  await input(page,'wait','',6000);
  await expect(page.getByTestId('live-requests')).toContainText('冻结 5000 ms');
  await input(page,'switch','enable');
  await input(page,'power');
  await expect(door(page,3)).toContainText('开门中');
  await expect(page.getByTestId('last-power')).toContainText('冻结 5000 ms');
  await click(page,'断电保持');
  await click(page,'编辑保留');
  await label(page,'断电时钟').selectOption('continue');
  await click(page,'更新保留');
  await click(page,'核对断电策略');
  await click(page,'确认变更');
  await verifySources(page);
  await click(page,'事件回放');
  await click(page,'从同一初态重放');
  await expect(door(page,3)).toContainText('全关');
  await click(page,'断电保持');
  await click(page,'恢复订单默认');
  await click(page,'核对断电策略');
  await click(page,'确认变更');
  expect((await readOrder(page)).project.rules.retention).toEqual([]);
});

test('G1 keeps partial numeric input editable and the laptop navigation in one row',async({page})=>{
  await page.setViewportSize({width:1024,height:768});
  await create(page);
  const tabs=page.getByRole('navigation',{name:'工作台'}).getByRole('button');
  const rows=await tabs.evaluateAll(items=>new Set(items.map(b=>b.getBoundingClientRect().top)).size);
  expect(rows).toBe(1);
  await edit(page,3,'车外');
  const duration=label(page,'记忆时长（毫秒）');
  await duration.fill('');
  await expect(label(page,'许可不足时')).toHaveValue('timed');
  await duration.fill('0');
  await click(page,'核对门控');
  await expect(page.getByRole('alert')).toContainText('记忆时长');
  await duration.fill('2600');
  await accept(page);
  expect((await readOrder(page)).project.rules.policies[2]?.outside.memory).toBe(2600);
});

test('G1 and G2 show an inherited manual condition and preserve it across a motion edit',async({page})=>{
  const {sample,verify}=await import('../studio/m5-orders');
  const {syncRecords}=await import('../../packages/project/src/order-records');
  const {encodeEngineering}=await import('@cv/project');
  const {sampleResources}=await import('../../tools/m3-sample');
  const original=sample();
  const d=original.rules.policies.find(r=>r.door==='D2')!;
  d.manual.requires=[{id:'stroller',on:true}];
  syncRecords(original);
  await open(page,Buffer.from(await encodeEngineering(verify(original),sampleResources())));
  await click(page,'车门控制');
  const cell=button(page,'编辑 2 号门手动');
  await expect(cell).toContainText('原单条件');
  await expect(cell).toContainText('婴儿车');
  await cell.click();
  await expect(page.getByRole('dialog')).toContainText('原单手动开门条件');
  await click(page,'运动与防夹');
  await label(page,'开门运动（毫秒）').fill('1720');
  await accept(page);
  const {project}=await readOrder(page);
  const copy=project.rules.policies.find(r=>r.door==='D2')!;
  expect(copy.openingMs).toBe(1720);
  expect(copy.manual).toEqual(d.manual);
});

test('G3 keeps another door opened by the selected sensor in view',async({page})=>{
  const {sample,verify}=await import('../studio/m5-orders');
  const {configureRule,encodeEngineering}=await import('@cv/project');
  const {sampleResources}=await import('../../tools/m3-sample');
  const {project}=configureRule(sample(),{title:'中门感应开前门',trigger:'sensor',scope:['D2'],mode:'match',
    when:{kind:'sensor',id:'D2',on:true},priority:10,noop:true,hit:[{kind:'open',id:'D1'}],miss:[]});
  await open(page,Buffer.from(await encodeEngineering(verify(project),sampleResources())));
  await begin(page);
  await input(page,'sensor','D2');
  await expect(door(page,1)).toContainText('控制来源 · 手动');
  await label(page,'按条件查看门组').selectOption('beam-D2');
  await expect(door(page,1)).toContainText('控制来源 · 手动');
  await expect(door(page,2)).toContainText('防夹 · 阻挡');
  await expect(door(page,3)).toHaveCount(0);
});

test('G1 and G2 keep the chosen door even if it controls an earlier door',async({page})=>{
  const {sample,verify}=await import('../studio/m5-orders');
  const {configureRule,encodeEngineering}=await import('@cv/project');
  const {sampleResources}=await import('../../tools/m3-sample');
  const {project}=configureRule(sample(),{title:'中门开前门',trigger:'opening',scope:['D2'],mode:'match',
    when:{kind:'power',on:true},priority:10,noop:true,hit:[{kind:'open',id:'D1'}],miss:[]});
  await open(page,Buffer.from(await encodeEngineering(verify(project),sampleResources())));
  await click(page,'车门控制');
  await click(page,'选择门控 2 号门');
  await expect.soft(button(page,'选择门控 2 号门')).toHaveAttribute('aria-pressed','true');
  await click(page,'编辑运动与防夹');
  await expect.soft(page.getByRole('dialog')).toHaveAccessibleName('G1 · 2 号门');
  await click(page,'取消');
  await click(page,'选择门控 1 号门');
  await click(page,'编辑 2 号门车外');
  await expect(page.getByRole('dialog')).toHaveAccessibleName('G1 · 2 号门');
  const delay=label(page,'关门延时（毫秒）');
  await expect(delay).toHaveValue('5000');
  await delay.fill('3750');
  await accept(page);
  const {project:copy}=await readOrder(page);
  expect(copy.rules.policies.find(r=>r.door==='D1')).toEqual(project.rules.policies.find(r=>r.door==='D1'));
  expect(copy.rules.policies.find(r=>r.door==='D2')!.outside.close!.ms).toBe(3750);
});

test('G3 configures an independent residual timer on a door-only request, restores its remaining time and expires it',async({page})=>{
  const {sample,verify}=await import('../studio/m5-orders');
  const {configureRequest,requestSettings,encodeEngineering}=await import('@cv/project');
  const {sampleResources}=await import('../../tools/m3-sample');
  const p=sample(),id='open-out2';
  const q=configureRequest(p,id,{...requestSettings(p,id),lights:[{channel:'bell',ms:4000,residual:true,retime:false}]});
  await open(page,Buffer.from(await encodeEngineering(verify(q),sampleResources())));
  await click(page,'车门控制');
  await click(page,'断电保持');
  for (const kind of ['active','feedback']) {
    await label(page,'保留类别').selectOption(kind);
    await label(page,'保留对象').selectOption(id);
    await click(page,'添加保留');
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(0);
  }
  await click(page,'核对断电策略');
  await click(page,'确认变更');
  await verifySources(page);
  await begin(page);
  const status=page.getByTestId('live-requests');
  await input(page,'switch','enable');
  await input(page,'press','out2');
  await expect(status).toContainText('无活动或暂存请求');
  await expect(status).toContainText('剩余 4000 ms');
  await input(page,'power','',1000,false);
  await expect(status).toContainText('冻结 3000 ms');
  await input(page,'power','',5000);
  await expect(status).toContainText('剩余 3000 ms');
  await input(page,'wait','',3000);
  await expect(status).not.toContainText('剩余');
});
