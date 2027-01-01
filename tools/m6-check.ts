import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';
import { assembleCustomer, encodeEngineering, openEngineering, previewOrder, saveRevision,
  validateProject, validationNotes, type StudioProject } from '@cv/project';
import { digest } from './m3-sample-archive';
import { checkDemo } from './m5-traces';
import { tenFlows } from './m6-examples';
import { checkExchange } from './m6-exchange';
import { studioResources } from './resource-catalog';

export async function checkGuide(dir:string) {
  const browser=await chromium.launch({channel:process.env.CV_BROWSER??'chrome'});
  try {
    const context=await browser.newContext({offline:true});
    const requests:string[]=[];
    context.on('request',r=>{if(/^https?:|^wss?:/.test(r.url())) requests.push('network');});
    context.on('weberror',e=>requests.push(e.error().name));
    const page=await context.newPage();
    await page.goto(pathToFileURL(join(dir,'START.html')).href);
    assert.equal(await page.locator('img').count(),3);
    assert.ok(await page.locator('img').evaluateAll(images=>images.every(img=>
      img instanceof HTMLImageElement && img.naturalWidth>=640)));
    for (const [lang,title] of [['zh-Hans','从录制到独立验证'],['en','Record a flow and verify the result']] as const) {
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      assert.equal((await page.locator('h1').innerText()).trim(),title);
      await page.locator('details').evaluateAll(list=>list.forEach(e=>e.setAttribute('open','')));
      for(const width of [375,1280]) {
        await page.setViewportSize({width,height:850});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' / '+width);
      }
      await page.locator('#language').click();
    }
    const opening=context.waitForEvent('page');
    await page.locator('.launch').click();
    const studio=await opening;
    await studio.getByRole('button',{name:'新建订单',exact:true}).waitFor();
    assert.equal(studio.url(),pathToFileURL(join(dir,'Studio-M6.html')).href);
    assert.deepEqual(requests,[]);
    return {browser:browser.version(),widths:[375,1280],languages:['zh-Hans','en'],launch:true};
  } finally {await browser.close();}
}

type Report=Awaited<ReturnType<typeof validateProject>>;
const statuses=(r:Report)=>r.flows.map(f=>f.status);

export async function checkPack(dir:string,output:(name:string)=>Buffer,prior?:Buffer) {
  const template=readFileSync('apps/player/dist/customer/template.html','utf8');
  const resources=studioResources();
  const put=(name:string,bytes:Uint8Array|string)=>writeFileSync(join(dir,name),bytes,{flag:'wx'});
  const note=(name:string,record:unknown)=>put('checks/'+name+'.json',JSON.stringify(record,null,2)+'\n');
  for (const folder of ['project','checks','workspaces']) mkdirSync(join(dir,folder));
  for (const image of ['delay','entry','both','batch']) put('checks/'+image+'.png',output(image+'.png'));
  const observed:unknown[]=[];
  const player=(p:StudioProject)=>digest(assembleCustomer(template,previewOrder(p)));
  async function inspect(name:string,bytes=output(name+'.cvproj')) {
    const path='project/'+name+'.cvproj';
    put(path,bytes);
    const back=readFileSync(join(dir,path));
    assert.ok(bytes.equals(back));
    const doc=await openEngineering(back,resources);
    assert.equal(doc.status,'ready');
    const p=doc.project;
    const r=await validateProject(p);
    assert.equal(r.error,'',name);
    const playerDigest=player(p);
    observed.push({path,sha256:digest(back),bytes:back.length,format:doc.sourceFormat,manifest:p.manifest,
      initial:p.order.initial,flows:statuses(r),cases:r.cases.map(c=>c.status),branches:r.targets.map(t=>t.status),
      covered:r.covered,playerDigest});
    return {p,r,playerDigest};
  }

  const base=await inspect('demo-base');
  const source=await inspect('demo-source');
  const previous=checkDemo(base.p,source.p);
  const difference=await inspect('demo-difference');
  const correction=await inspect('demo-corrected');
  for(const [item,expected] of [[difference,5000],[correction,3000]] as const) {
    assert.equal(item.p.manifest.id,source.p.manifest.id);
    assert.deepEqual(item.p.rules,source.p.rules);
    assert.deepEqual(statuses(item.r),[expected===3000?'pass':'difference']);
    const {record}=item.r.flows[0]!;
    const observation=record!.sequence.steps[0]!.checks[0]!.expect;
    assert.equal(observation.kind,'duration');
    assert.equal(observation.ms,expected);
    assert.equal(record!.rows[0]!.checks[0]!.actual,3000);
    assert.deepEqual(record!.events.filter(e=>e.kind==='opened'||e.kind==='closing').map(e=>e.at),[1600,4600]);
  }
  assert.equal(difference.r.flows[0]!.owner,correction.r.flows[0]!.owner);
  note('door-delay',{previous,first:difference.p.verification.records,corrected:correction.p.verification.records});

  const empty=await inspect('missing');
  for(const [name,expected] of [['missing',[]],['one',['pass']],['missed',['pass','missed']],
    ['complete',['pass','pass']],['expired',['stale','pass']],['policy-changed',['stale','stale']]] as const) {
    const {p,r,playerDigest}=name==='missing'?empty:await inspect(name);
    assert.equal(p.manifest.id,empty.p.manifest.id);
    assert.deepEqual(previewOrder(p).flows,[]);
    assert.deepEqual(r.cases.map(c=>c.status),expected,name);
    assert.equal(r.covered,name==='complete');
    assert.equal(r.targets.length,2);
    if(name!=='policy-changed') assert.equal(playerDigest,empty.playerDigest);
    else {
      assert.notEqual(playerDigest,empty.playerDigest);
      assert.equal(previewOrder(p).doors[1]!.outside.close?.ms,4000);
    }
    if(name==='complete') {
      const pairs=r.cases.map(c=>c.record!.witness);
      assert.deepEqual(pairs.map(events=>events.map(e=>[e.kind,e.at,e.value])),['stroller','sensor'].map(left=>
        [['held',2200,left],['held',2700,''],['timer',2700,5000]]));
      note('release-orders',{targets:r.targets,records:p.verification.records});
    }
  }

  const partial=await inspect('ten-unrun');
  const batch=await inspect('ten');
  const expected=['pass','difference','timeout','pass','pass','timeout','pass','difference','pass','pass'];
  assert.deepEqual(statuses(partial.r),expected.map((s,i)=>i===5?'untested':s));
  assert.deepEqual(statuses(batch.r),expected);
  assert.equal(partial.playerDigest,batch.playerDigest);
  for(const i of [1,7]) assert.deepEqual(batch.r.flows[i]!.record!.rows.map(r=>r.result),['difference','difference']);
  for(const i of [2,5]) assert.deepEqual(batch.r.flows[i]!.record!.rows.map(r=>[r.at,r.result,r.command]),
    [[8000,'timeout',null],[8000,'uncovered',null]]);
  // Apply pre-authored changes to the same order. Confirm exactly four
  // programs require revalidation and keep every step identity intact.
  const edited=tenFlows(true,batch.p);
  const stale=await validateProject(edited);
  assert.deepEqual(statuses(stale),expected.map(s=>s==='pass'?'pass':'stale'));
  const fixed=await validateProject(edited,'all');
  const saved=saveRevision(fixed.project,'ten-corrected',new Date().toISOString());
  const repaired=await inspect('ten-corrected',Buffer.from(await encodeEngineering(saved,resources)));
  const identities=(p:StudioProject)=>p.scenarios.flows.map(f=>[f.id,f.steps.map(s=>[s.id,s.checks.map(c=>c.id)])]);
  assert.deepEqual(identities(repaired.p),identities(batch.p));
  assert.equal(repaired.p.manifest.id,batch.p.manifest.id);
  assert.deepEqual(statuses(repaired.r),Array(10).fill('pass'));
  assert.equal(repaired.r.covered,false);
  note('batch',{partial:validationNotes(partial.r),all:validationNotes(batch.r),corrected:validationNotes(repaired.r)});
  const exchange=await checkExchange(join(dir,'workspaces'),template,prior);
  note('exchange',exchange);
  return {observed,exchangeFiles:Object.keys(exchange.files).length};
}
