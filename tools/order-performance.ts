import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser, type Locator, type Page } from '@playwright/test';
import { studioResources } from './resource-catalog';
import { verifyMeasuredSave } from './order-load';
import type { RulePhase, ruleCycle, rulePhases, verifyRuleSave } from './rule-performance';
import type { Load } from './customer-load';
import { report, sample, type Sample } from './measurement';
import { browserSample, resources } from './profile-browser';

const channel = process.env.CV_BROWSER ?? 'chrome';
const url = pathToFileURL(resolve('apps/studio/dist/index.html')).href + '#m4';
const button = (page:Page,name:string) => page.getByRole('button',{name,exact:true});
const label = (page:Page,name:string) => page.getByLabel(name,{exact:true});
const paint = (page:Page) => page.evaluate(()=>new Promise<void>(done=>
  requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
const control = '初态 · 乘客自助开门使能';
type Save = (stage:string,data:unknown)=>void;
type Phase = 'open' | 'edit' | 'view' | 'save' | RulePhase;
type RuleProfile = { rulePhases:typeof rulePhases; ruleCycle: typeof ruleCycle; verifyRuleSave: typeof verifyRuleSave };

export async function library(browser:Browser, fault:()=>void) {
  const page = await browser.newPage({offline:true,viewport:{width:1366,height:768}});
  page.on('pageerror',fault);
  page.on('request',r=>{ if (/^(https?|wss?):/.test(r.url())) fault(); });
  page.setDefaultTimeout(90000);
  await page.goto(url);
  const start = button(page,'新建订单');
  await start.waitFor();
  assert.ok(await start.isEnabled());
  await paint(page);
  return page;
}

const vehicle = '.geometry-card .fleet > :is(canvas,svg.cv-plane)';
// Match M3's visible feedback boundary. Keep the wall times including the
// automation protocol separately. A timeout or a bad final state still fails.
async function feedback(control: Locator, phase: 'edit' | 'view') {
  return control.evaluate((node, { phase, vehicle }) => new Promise<number>((done, fail) => {
    const start = performance.now();
    (node as HTMLElement).click();
    function correct() {
      if (phase==='edit') {
        const text = node.parentElement?.querySelector('small');
        return node instanceof HTMLInputElement && node.checked && text?.innerText==='开' &&
          text.getBoundingClientRect().width > 0 && document.querySelector('.project-bar .warning')?.textContent==='有未保存修改';
      }
      const area = document.querySelector(vehicle)?.getBoundingClientRect();
      const station = document.querySelector<HTMLInputElement>('[aria-label="2 号门中心 mm"]');
      return area && area.width>0 && area.height>0 && station?.value==='6400' && station.getBoundingClientRect().width>0;
    }
    let seen = false;
    function frame() {
      const visible = !!correct();
      if (seen && visible) done(performance.now()-start);
      else if (performance.now()-start>90000) fail(new Error('Missing visible feedback'));
      else { seen=visible; requestAnimationFrame(frame); }
    }
    requestAnimationFrame(frame);
  }), { phase, vehicle });
}

async function rendering(page: Page) {
  return page.locator(vehicle).evaluate(element=>{
    const canvas = element instanceof HTMLCanvasElement;
    const context = canvas ? element.getContext('webgl2') : null;
    if (canvas && !context) throw Error('Missing 3D context');
    const debug = context?.getExtension('WEBGL_debug_renderer_info');
    const rect = element.getBoundingClientRect();
    if (!rect.width || !rect.height) throw Error('Missing vehicle view');
    return {
      element:element.localName, width:rect.width, height:rect.height, viewport:[innerWidth,innerHeight],
      gpu:context && debug ? String(context.getParameter(debug.UNMASKED_RENDERER_WEBGL)) : null,
    };
  });
}

export async function startOrders(smoke:boolean, save:Save) {
  const startup:Sample[] = [];
  for (let i=0; i<(smoke ? 1 : 5); i++) {
    let browser:Browser|undefined;
    let page:Page|undefined;
    let failed = false;
    try {
      startup.push(await sample(async signal=>{
        browser = await chromium.launch({channel,timeout:20000});
        signal.addEventListener('abort',()=>{ void browser?.close().catch(()=>{}); },{once:true});
        page = await library(browser,()=>{failed=true;});
        assert.ok(!failed);
      }));
      save('startup-'+i,report('startup',startup,'cold'));
      assert.ok(startup.at(-1)?.ok && page);
      const ready:Page = page;
      save('browser-'+i,{channel,version:ready.context().browser()?.version(),viewport:ready.viewportSize()});
      await button(ready,'新建订单').click();
      await label(ready,'新订单号').fill('P1-09');
      assert.ok(!failed);
    } finally { await browser?.close(); }
  }
  return report('startup',startup,'cold');
}

export async function measureOrders(size:Load, file:string, smoke:boolean, save:Save, rules?:RuleProfile) {
  const {tier,axis,...counts} = size;
  const catalog = studioResources();
  const browser = await chromium.launch({channel});
  const phases:Phase[]=['open',...(rules?.rulePhases ?? ['edit','view'] as const),'save'];
  const records = new Map<Phase,Sample[]>(phases.map(phase=>[phase,[]]));
  const harness: Partial<Record<Phase,Sample[]>> = {};
  const memory: {at:number;phase:string;bytes:number|null;cpuSeconds:number;processes:number}[] = [];
  const renderings:Awaited<ReturnType<typeof rendering>>[] = [];
  const reads:{downloadMs:number;readMs:number;validateMs:number;bytes:number;digest:string}[] = [];
  const start = performance.now();
  let current = 'library';
  let failed = false;
  let sampling:Promise<void>|undefined;
  let misses = 0;
  function observe() {
    if (!sampling) sampling = resources(browser).then(r=>{
      memory.push({at:performance.now()-start,phase:current,bytes:r.rssBytes,cpuSeconds:r.cpuSeconds,processes:r.processCount});
    }).catch(()=>{ misses++; }).finally(()=>{sampling=undefined;});
    return sampling;
  }
  const timer = setInterval(observe,200);
  const snapshot = () => ({
    tier,axis,counts,smoke,channel,version:browser.version(),failed,reads,misses,renderings,harness,
    peakBrowserBytes:memory.reduce<number|null>((m,s)=>s.bytes===null?m:Math.max(m??0,s.bytes),null),
    operations:[...records].map(([name,rows])=>report(name,rows)),
    peakHarnessBytes:process.resourceUsage().maxRSS*1024,
  });
  try {
    await observe();
    for (let i=0;i<(smoke?1:20);i++) {
      current='library';
      const page = await library(browser,()=>{failed=true;});
      const enabled = label(page,control);
      const run = async (phase:Phase,action:()=>Promise<number|void>)=>{
        current=phase;
        let observed = 0;
        const wall = await browserSample(browser,async()=>{
          const ms = await action();
          if (ms !== undefined) {
            assert.ok(typeof ms==='number' && ms>0 && Number.isFinite(ms));
            observed=ms;
          }
          assert.ok(!failed);
        },120000);
        if (!['open','save','preview'].includes(phase)) (harness[phase]??=[]).push(wall);
        const row:Sample = wall.ok && observed ? {ok:true,ms:observed} : wall;
        records.get(phase)!.push(row);
        save(phase+'-'+(i+1),row);
        if (!row.ok) failed=true;
        assert.ok(row.ok);
      };
      try {
        await run('open',async()=>{
          await page.locator('input[accept=".cvproj"]').setInputFiles(file);
          await button(page,'打开工程').click();
          await enabled.waitFor();
          assert.ok(await enabled.isEnabled() && !(await enabled.isChecked()));
          await paint(page);
        });
        await observe();
        if (rules) await rules.ruleCycle(page,run);
        else {
          // Measure from issuing the edit, without Playwright's scrolling
          // and pointer stability delays. Use the real React input handler.
          await enabled.scrollIntoViewIfNeeded();
          await run('edit',async()=>{
            const elapsed = await feedback(enabled,'edit');
            assert.ok(await enabled.isChecked());
            assert.equal(await enabled.locator('..').locator('small').innerText(),'开');
            assert.ok(await page.getByText('有未保存修改',{exact:true}).isVisible());
            return elapsed;
          });
          await run('view',async()=>{
            const elapsed = await feedback(button(page,'车辆与门'),'view');
            assert.ok(await page.locator(vehicle).isVisible());
            assert.equal(await label(page,'2 号门中心 mm').inputValue(),'6400');
            return elapsed;
          });
          renderings.push(await rendering(page));
        }
        await observe();
        await run('save',async()=>{
          const begin = performance.now();
          const [download] = await Promise.all([
            page.waitForEvent('download'),button(page,'保存工程').evaluate(el=>(el as HTMLButtonElement).click()),
          ]);
          const path = await download.path();
          const written = performance.now();
          const bytes = await readFile(path);
          const read = performance.now();
          if (rules) await rules.verifyRuleSave(size,bytes,catalog);
          else await verifyMeasuredSave(size,bytes,catalog);
          const digest = createHash('sha256').update(bytes).digest('hex');
          reads.push({downloadMs:written-begin,readMs:read-written,validateMs:performance.now()-read,bytes:bytes.length,digest});
        });
        await observe();
        save('cycle-'+(i+1),snapshot());
      } finally { await page.close(); }
    }
  } catch(error) {
    failed=true;
    throw error;
  } finally {
    clearInterval(timer);
    // Closing a timed-out renderer can strand an in-flight CDP sample.
    // Keep the failure log even if the process no longer answers.
    if (sampling) {
      let guard:ReturnType<typeof setTimeout>|undefined;
      try {
        await Promise.race([sampling,new Promise<void>(done=>{
          guard=setTimeout(()=>{misses++;done();},2000);
        })]);
      } finally {clearTimeout(guard);}
    }
    save('memory',memory);
    save('results',snapshot());
    await browser.close();
  }
  assert.ok(!failed);
  return snapshot();
}
