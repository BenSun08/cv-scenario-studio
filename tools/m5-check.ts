import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from '@playwright/test';
import { openEngineering, previewOrder } from '@cv/project';
import { click, label, readOrder } from '../tests/browser/m4-workbench';
import { preview, scene, verifySources } from '../tests/browser/m5-workbench';
import { alignFront, buildHarbor, rehearseGuide } from './harbor-journey';
import { checkHarbor } from './m5-order-check';
import { checkDemo, checkRevision } from './m5-traces';
import { digest, packageSample } from './m3-sample-archive';
import { makeSample } from './m3-sample';
import { buildBase, fresh } from './order-journey';
import { studioResources } from './resource-catalog';

async function revise(page:Page,url:string,bytes:Buffer,initial:string) {
  await fresh(page,url,bytes);
  await click(page,'继续修订');
  await click(page,'参数矩阵');
  const input=label(page,'2 号门车外延时（秒）');
  assert.equal(await input.inputValue(),initial);
  await input.fill('3');
  await click(page,'核对修改');
  await click(page,'确认套用');
}

async function configureDemo(page:Page) {
  await click(page,'业务规则');
  await click(page,'功能预设');
  await label(page,'预设').selectOption('permission');
  await label(page,'触发对象').selectOption('out2');
  await label(page,'许可开关').selectOption('enable');
  await label(page,'预设规则名').fill('二门车外许可');
  await click(page,'按值复制');
  await click(page,'确认变更');
  await click(page,'车门控制');
  await click(page,'选择门控 3 号门');
  await click(page,'编辑运动与防夹');
  await label(page,'保持 · 婴儿车模式').check();
  await click(page,'核对门控');
  await click(page,'确认变更');
  await click(page,'试演与反查');
  await label(page,'反馈设备').selectOption('chair');
  await click(page,'配置请求 上车辅助请求');
  await click(page,'编辑反馈');
  await click(page,'灯光与背光');
  for (const [name,ms] of [['轮椅','12000'],['婴儿车','15000']] as const) {
    await label(page,name+' · 定时').check();
    await label(page,name+' · 毫秒').fill(ms);
  }
  await click(page,'核对反馈');
  await click(page,'确认变更');
  await verifySources(page);
  return readOrder(page);
}

export async function buildDemo(page:Page,url:string,base:Buffer) {
  await revise(page,url,base,'5');
  return configureDemo(page);
}

export async function handoff(dir:string,prior?:Buffer) {
  const catalog=studioResources();
  const observed:unknown[]=[];
  const put=(name:string,data:unknown)=>writeFileSync(join(dir,'checks',name+'.json'),
    JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  async function keep(name:string,bytes:Buffer) {
    const path=join(dir,'project',name+'.cvproj');
    writeFileSync(path,bytes,{flag:'wx'});
    const copy=readFileSync(path);
    assert.ok(bytes.equals(copy));
    const doc=await openEngineering(copy,catalog);
    assert.equal(doc.status,'ready');
    const p=doc.project;
    assert.equal(previewOrder(p).id,p.order.id);
    observed.push({name,digest:digest(copy),bytes:copy.length,format:doc.sourceFormat,manifest:p.manifest,
      history:p.studio.history,initial:p.order.initial,source:p.studio.reference});
    return p;
  }
  const url=pathToFileURL(join(dir,'Studio-M5.html')).href;
  const browser=await chromium.launch({channel:process.env.CV_BROWSER??'chrome'});
  try {
    const page=await browser.newPage({offline:true,viewport:{width:1440,height:960}});
    const errors:string[]=[];
    page.on('pageerror',e=>errors.push(e.name));
    page.on('request',r=>{if (/^(https?|wss?):/.test(r.url())) errors.push('network');});
    page.setDefaultTimeout(15000);
    const photo=(name:string)=>page.screenshot({path:join(dir,'checks',name+'.png')});
    const base=prior??(await buildBase(page,url)).bytes;
    const previous=await keep('DEMO-ARCH-001-base',base);
    const demo=await buildDemo(page,url,base);
    const working=await keep('DEMO-ARCH-001',demo.bytes);
    put('demo',checkDemo(previous,working));
    await fresh(page,url,demo.bytes);
    await click(page,'打开工程');
    const guest=await preview(page);
    await guest.getByRole('button',{name:'上车请求',exact:true}).click();
    await scene(page,'S05');
    await label(page,'反馈设备').selectOption('chair');
    await page.getByTestId('current-demands').getByText(/灯光剩余/).first().waitFor();
    await photo('feedback');
    await scene(page,'S13',false);
    await guest.getByRole('button',{name:'操作与响应',exact:true}).click();
    assert.equal(await guest.locator('[data-event=pressed]').count(),1);

    const original=await packageSample(makeSample());
    assert.equal(digest(original),'18c878a653765b9bd8cdeb15bea4bb0da0a3dd5108515cde0f134a36f829bebc');
    const orbit=await keep('ORBIT-417',original);
    await revise(page,url,original,'4.1');
    await verifySources(page);
    const revised=await readOrder(page);
    const early=await keep('ORBIT-417-early',revised.bytes);
    put('orbit',checkRevision(orbit,early));
    await fresh(page,url,revised.bytes);
    await click(page,'打开工程');
    await click(page,'试演与反查');
    await label(page,'复验流程').selectOption('release');
    await click(page,'复验当前流程');
    await page.locator('[data-reason="early"]').first().waitFor();
    await photo('early');

    const first=await buildHarbor(page,url);
    const attempt=await keep('HARBOR-518-first',first.bytes);
    put('harbor-first',checkHarbor(attempt,'template'));
    const aligned=await alignFront(page,url,first.bytes);
    const project=await keep('HARBOR-518',aligned.bytes);
    assert.equal(attempt.manifest.id,project.manifest.id);
    assert.ok(project.studio.history.includes(attempt.manifest.snapshot));
    assert.equal(project.scenarios.flows.length,0);
    const harbor=checkHarbor(project);
    put('harbor',harbor);
    const guide=await rehearseGuide(page,url,aligned.bytes,harbor);
    await fresh(page,url,aligned.bytes);
    await click(page,'打开工程');
    await click(page,'业务规则');
    await click(page,'L2 判定表');
    await page.getByTestId('rule-table').waitFor();
    await photo('permissions');
    assert.deepEqual(errors,[]);
    return {observed,guide,errors,browser:browser.version(),base:prior?'M4 pinned':'M4 UI reconstruction'};
  } finally {await browser.close();}
}
