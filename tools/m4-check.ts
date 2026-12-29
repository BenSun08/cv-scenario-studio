import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { compareOrders, openEngineering, previewOrder, type StudioProject } from '@cv/project';
import { button, click, label, readOrder, upload, selectedId } from '../tests/browser/m4-workbench';
import { buildBase, fresh, inspectVehicle, referenceBus, trialSwitch } from './order-journey';
import { digest, packageSample } from './m3-sample-archive';
import { makeSample, variants } from './m3-sample';
import { studioResources } from './resource-catalog';

// Fixed at M3 handoff. Never rewrite a compatibility expectation to match
// the latest generator or derive a verdict from the Studio summary.
const pins = {
  complete:'18c878a653765b9bd8cdeb15bea4bb0da0a3dd5108515cde0f134a36f829bebc',
  pending:'92eb4a41e0e445a45d85a9b8151fc5262581593721145faf60e54796bf5283c5',
  unsupported:'e207d40b23fe01c7c070dbf95a98aa13cfb3212e913b18423bf4ba5eed0b71ba',
};
const expected = {
  'DEMO-ARCH-001':{layout:'solo-3',initial:[trialSwitch,'乘客自助开门使能'],scope:3,template:'T1-button 2.0.0'},
  'DEMO-04':{layout:'artic-4',doors:['swing-1','slide-2','swing-2','slide-1'],sameButton:['S05','S13'],trialResets:true},
  'TEST-003':{layout:'solo-2',missing:'mount-tail-pad/door → tail',flows:5,cases:2,preview:false},
  'TEST-015':{added:['release-key'],otherBusinessFields:'unchanged',originalSave:9,workingSave:10},
  'ORBIT-417-pending':{missing:'former-enable',preview:false},
  'ORBIT-417-unsupported':{protected:'split-service-v2'},
  'A+B':{sameProject:true,sameSave:true,relation:'fork',differentSnapshots:true},
};

export async function handoff(dir:string) {
  const catalog = studioResources();
  const observed:unknown[] = [];
  async function keep(name:string,bytes:Buffer,status:'ready'|'pending'|'protected') {
    const path = join(dir,'project',name+'.cvproj');
    writeFileSync(path,bytes,{flag:'wx'});
    const copy = readFileSync(path);
    assert.ok(bytes.equals(copy));
    const result = await openEngineering(copy,catalog);
    assert.equal(result.status,status);
    const p = result.status!=='protected'?result.project:undefined;
    observed.push({name,status:result.status,digest:digest(copy),bytes:copy.length,id:p?.manifest.id,
      snapshot:p?.manifest.snapshot,revision:p?.manifest.revision,save:p?.manifest.workingSave,
      source:p?.studio.reference,layout:p?.vehicle.layout,initial:p?.order.initial,issues:result.issues,
      flows:p?.scenarios.flows.length,cases:p?.verification.cases.length,missing:p?.sources.pending});
    if (p && status==='ready') assert.equal(previewOrder(p).id,p.order.id);
    if (p && status==='pending') assert.throws(()=>previewOrder(p));
  }
  for (const key of variants) {
    const bytes = await packageSample(makeSample(key));
    assert.equal(digest(bytes),pins[key]);
    await keep('ORBIT-417'+(key==='complete'?'':'-'+key),bytes,
      key==='unsupported'?'protected':key==='pending'?'pending':'ready');
  }
  const file = (name:string)=>readFileSync(join(dir,'project',name+'.cvproj'));
  const url = pathToFileURL(join(dir,'Studio-M4.html')).href;
  const browser = await chromium.launch({channel:process.env.CV_BROWSER??'chrome'});
  try {
    const page = await browser.newPage({offline:true,viewport:{width:1440,height:960}});
    page.setDefaultTimeout(12000);
    const errors:string[]=[];
    page.on('pageerror',()=>errors.push('runtime'));
    page.on('request',r=>{if (/^(https?|wss?):/.test(r.url())) errors.push('network');});
    const photo = (name:string)=>page.screenshot({path:join(dir,'checks',name+'.png')});
    const base = await buildBase(page,url);
    await keep('DEMO-ARCH-001',base.bytes,'ready');
    const mixed = await referenceBus(page,url,base);
    assert.equal(compareOrders(base.project,mixed.project).relation,'reference');
    await keep('DEMO-04',mixed.bytes,'ready');
    await inspectVehicle(page,url,mixed);
    await click(page,'侧视');
    await photo('mixed');
    for (const [layout,name] of [['单节两门','DEMO-01'],['铰接三门','DEMO-03']] as const) {
      await fresh(page,url);
      await click(page,'新建订单');
      await label(page,'新订单号').fill(name);
      await label(page,layout).check();
      await click(page,'建立工程');
      const {bytes,project} = await readOrder(page);
      assert.equal(project.vehicle.layout,name==='DEMO-01'?'solo-2':'artic-3');
      await keep(name,bytes,'ready');
    }

    const branches:StudioProject[]=[];
    for (const key of ['A','B']) {
      await fresh(page,url,base.bytes);
      await click(page,'继续修订');
      await page.locator('.order-overview').getByLabel('工程备注').fill('M4-'+key);
      await click(page,'应用备注');
      const fork = await readOrder(page);
      await keep('FORK-'+key,fork.bytes,'ready');
      branches.push(fork.project);
    }
    const [a,b]=branches;
    assert.equal(a!.manifest.id,b!.manifest.id);
    assert.equal(a!.manifest.workingSave,b!.manifest.workingSave);
    assert.notEqual(a!.manifest.snapshot,b!.manifest.snapshot);
    assert.equal(compareOrders(a!,b!).relation,'fork');
    await fresh(page,url);
    await upload(page,file('FORK-A'),'FORK-A.cvproj');
    await button(page,'打开工程').waitFor();
    await upload(page,file('FORK-B'),'FORK-B.cvproj');
    await page.getByText(/同工程分叉/).first().waitFor();
    await click(page,'查看差异');
    await page.getByText('order.json#/note',{exact:true}).waitFor();
    await page.getByText('FORK-A.cvproj → FORK-B.cvproj',{exact:true}).waitFor();
    await photo('fork');
    await fresh(page,url,file('ORBIT-417'));
    await click(page,'打开工程');
    await label(page,'初态 · 乘客自助开门使能').check();
    const received = await readOrder(page);
    const {manifest,studio,...data} = received.project;
    const complete = makeSample();
    const expectedCopy = structuredClone(complete);
    expectedCopy.order.initial.on.push('release-key');
    assert.deepEqual({...data,manifest:complete.manifest},expectedCopy);
    assert.equal(manifest.workingSave,10);
    assert.deepEqual(studio.history,[complete.manifest.snapshot]);
    await keep('TEST-015',received.bytes,'ready');
    await fresh(page,url,file('TEST-015'));
    await click(page,'打开工程');
    assert.ok(await label(page,'初态 · 乘客自助开门使能').isChecked());

    await fresh(page,url,file('ORBIT-417'));
    await click(page,'打开工程');
    await click(page,'车辆与门');
    await click(page,'更换车型');
    await label(page,'目标车型').selectOption('solo-2');
    await click(page,'采用建议');
    await click(page,'核对换型影响');
    await click(page,'确认变更');
    const pending = await readOrder(page);
    await keep('TEST-003',pending.bytes,'pending');
    const q = pending.project;
    assert.equal(q.vehicle.layout,'solo-2');
    assert.ok(q.sources.pending.some(g=>g.owner==='mount-tail-pad'&&g.field==='/door'&&g.target==='tail'));
    assert.deepEqual(q.verification,complete.verification);
    assert.deepEqual(q.scenarios.flows,complete.scenarios.flows);
    await fresh(page,url,file('TEST-003'));
    await click(page,'打开工程');
    await click(page,'试演与反查');
    await click(page,'开始试演');
    await page.getByRole('alert').waitFor();
    assert.equal(await page.locator('iframe').count(),0);
    await click(page,'来源核实');
    await label(page,'查找未决引用').fill('mount-tail-pad/door');
    await label(page,'显示工程标识与路径').check();
    await click(page,'定位 tail');
    assert.equal(await selectedId(page),'mount-tail-pad');
    await photo('missing');
    assert.equal(digest(file('ORBIT-417')),pins.complete);
    assert.ok(file('DEMO-ARCH-001').equals(base.bytes));
    assert.deepEqual(errors,[]);
    return {expected,observed,chrome:browser.version(),offline:true,errors};
  } finally { await browser.close(); }
}
