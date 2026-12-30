import { readFileSync } from 'node:fs';
import type { checkHarbor } from './m5-order-check';
import { expect, type Page } from '@playwright/test';
import { click, label, readOrder } from '../tests/browser/m4-workbench';
import { verifySources } from '../tests/browser/m5-workbench';
import { fresh } from './order-journey';

async function feedback(page:Page,wheelchair:boolean) {
  await click(page,wheelchair?'选择请求 轮椅下车请求':'选择请求 普通下车请求');
  await click(page,'编辑反馈');
  await label(page,'清除时点').selectOption(wheelchair?'opened':'opening');
  for (const n of [1,2,3,4])
    await label(page,'清除门 · '+n+' 号门').setChecked(n===2||(!wheelchair&&n===1));
  if (!wheelchair) {
    await label(page,'门已开时长（毫秒）').fill('1600');
    await label(page,'开始关门时').selectOption('next-opening');
    await label(page,'重复按键').selectOption('none');
  }
  await click(page,'灯光与背光');
  await expect(label(page,'启用司机 STOP')).toBeChecked();
  await click(page,'声音与开门');
  await label(page,'鸣响次数').fill(wheelchair?'2':'1');
  await label(page,'单次时长（毫秒）').fill('240');
  await label(page,'间隔（毫秒）').fill('160');
  await label(page,'重叠处理').selectOption('queue');
  await click(page,'核对反馈');
  await click(page,'确认变更');
}

async function gate(page:Page,n:2|3) {
  await click(page,'编辑 '+n+' 号门车外');
  await label(page,'开门许可 · 乘客自助开门使能').selectOption('on');
  await label(page,'许可不足时').selectOption(n===2?'none':'timed');
  if (n===3) {
    await label(page,'记忆时长（毫秒）').fill('8600');
    await label(page,'重按刷新 · 3 号门车外自助开门').check();
  }
  await label(page,'关门延时（毫秒）').fill(n===2?'4100':'4700');
  await click(page,'车内');
  await label(page,'关门延时（毫秒）').fill('6600');
  await click(page,'运动与防夹');
  await label(page,'开门运动（毫秒）').fill(n===2?'1700':'1500');
  await label(page,'关门运动（毫秒）').fill(n===2?'2200':'2400');
  await label(page,'保持 · 婴儿车模式').setChecked(n===2);
  await expect(label(page,'关门前检查')).toBeChecked();
  await expect(label(page,'关门中保护')).toBeChecked();
  if (n===2) {
    await click(page,'来源接管');
    await label(page,'允许 手动 → 车外').check();
  }
  await click(page,'核对门控');
  await click(page,'确认变更');
}

export async function buildHarbor(page:Page,url:string) {
  await fresh(page,url);
  await click(page,'新建订单');
  await label(page,'新订单号').fill('HARBOR-518');
  await label(page,'铰接四门').check();
  await click(page,'建立工程');
  await click(page,'业务规则');
  await click(page,'功能预设');
  await label(page,'预设').selectOption('permission');
  await label(page,'触发对象').selectOption('in4');
  await label(page,'许可开关').selectOption('enable');
  await label(page,'预设规则名').fill('末门使能许可');
  await click(page,'按值复制');
  await click(page,'确认变更');
  await click(page,'请求与反馈');
  await feedback(page,false);
  await feedback(page,true);
  await click(page,'车门控制');
  await gate(page,2);
  await gate(page,3);
  await click(page,'断电保持');
  await label(page,'保留类别').selectOption('waiting');
  await label(page,'保留对象').selectOption('open-out3');
  await label(page,'断电时钟').selectOption('freeze');
  await label(page,'再上电动作').selectOption('check');
  await click(page,'添加保留');
  await click(page,'核对断电策略');
  await click(page,'确认变更');
  await verifySources(page);
  return readOrder(page);
}

export async function alignFront(page:Page,url:string,bytes:Buffer) {
  await fresh(page,url,bytes);
  await click(page,'打开工程');
  await click(page,'业务规则');
  await click(page,'L3 事件回放');
  await click(page,'以订单初态开始');
  for (const [kind,id] of [['press','in4'],['switch','enable'],['press','in4']] as const) {
    await label(page,'输入类型').selectOption(kind);
    await label(page,'操作对象').selectOption(id);
    await click(page,'执行输入');
  }
  const events=page.getByTestId('path-events');
  await expect(events.locator('[data-kind=rule]')).toContainText([':miss',':hit']);
  await expect(events.locator('[data-kind=opening]')).toHaveCount(1);
  await click(page,'车门控制');
  await click(page,'选择门控 1 号门');
  await click(page,'编辑运动与防夹');
  await label(page,'开门运动（毫秒）').fill('1800');
  await label(page,'关门运动（毫秒）').fill('2100');
  await click(page,'核对门控');
  await click(page,'确认变更');
  await verifySources(page);
  return readOrder(page);
}

/** Use the printed relative times and control labels, with no scripted edits to a project. */
export async function rehearseGuide(page:Page,url:string,bytes:Buffer,reference:ReturnType<typeof checkHarbor>) {
  const guide=await page.evaluate(source=>{
    const doc=new DOMParser().parseFromString(source,'text/html');
    return Array.from(doc.querySelectorAll('article[data-run]'),row=>({
      run:row.getAttribute('data-run'),
      initial:row.querySelector('em')?.textContent,
      steps:Array.from(row.querySelectorAll('li'),item=>({
        ms:Number(item.querySelector('b')!.textContent),
        labels:item.querySelector('span')!.textContent!.split(' · '),
      })),
    }));
  },readFileSync('tools/m5-start.html','utf8'));
  const traces=[...reference.routes.map(r=>[r.flow,r.current.trace] as const),['tail',reference.tail] as const];
  expect(guide.map(row=>row.run)).toEqual(traces.map(([id])=>id));
  const runs=[];
  for (const [index,[id,trace]] of traces.entries()) {
    const row=guide[index]!;
    await fresh(page,url,bytes);
    await click(page,'打开工程');
    if (row.initial) await label(page,'初态 · '+row.initial).check();
    await click(page,'事件回放');
    await click(page,'以订单初态开始');
    let elapsed=0;
    for (const {ms,labels:[kind,subject,state]} of row.steps) {
      await label(page,'输入类型').selectOption({label:kind!});
      if (subject) await label(page,'操作对象').selectOption({label:subject});
      if (state) await label(page,'目标状态').selectOption({label:state});
      await label(page,'经过时间（毫秒）').fill(String(ms));
      await click(page,'执行输入');
      elapsed+=ms;
    }
    expect(elapsed).toBe(trace.now);
    const shown=await page.getByTestId('path-events').locator('[data-kind]').evaluateAll(items=>
      items.map(node=>[node.getAttribute('data-kind'),Number(node.getAttribute('data-at'))]));
    expect(shown,id).toEqual(trace.events.map(e=>[e.kind,e.at]));
    runs.push({id,elapsed,events:shown.length});
    if (row.initial) await click(page,'撤销');
  }
  return runs;
}
