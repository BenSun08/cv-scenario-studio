import assert from 'node:assert/strict';
import { chromium, type Locator } from '@playwright/test';
import { openEngineering, validateProject, validationNotes } from '@cv/project';
import { readFile } from 'node:fs/promises';
import { button, click } from '../tests/browser/m4-workbench';
import type { Load } from './customer-load';
import { report, type Sample } from './measurement';
import { library } from './order-performance';
import { browserSample, resources } from './profile-browser';
import { studioResources } from './resource-catalog';

type Save=(id:string,data:unknown)=>void;
type Memory={elapsedMs:number;sample:number;rssBytes:number|null;processCount:number;cpuSeconds:number};

// The button stays in place. Wait for a fresh complete rendering, never
// the prior successful summary left on screen while checks are running.
async function visibleResult(control:Locator,size:Load) {
  return control.evaluate((node,{flows,steps})=>new Promise<number>((resolve,reject)=>{
    const summary=()=>document.querySelector<HTMLElement>('[data-testid="validation-summary"]');
    const before=summary()?.dataset.run;
    const start=performance.now();
    if(!(node instanceof HTMLButtonElement) || node.disabled) {reject(Error('busy'));return;}
    node.click();
    function ready() {
      const view=summary();
      if(view?.dataset.run && view.dataset.run!==before && !node.hasAttribute('disabled')) {
        if(Number(view.dataset.steps)!==steps*flows ||
          document.querySelectorAll('[data-testid="validation-row"] [data-status="pass"]').length!==flows ||
          !view.innerText.includes('全部流程 '+flows+' / '+flows+' 通过')) {reject(Error('incomplete'));return;}
        requestAnimationFrame(()=>resolve(performance.now()-start));
      } else if(!node.hasAttribute('disabled') && document.querySelector('.validation [role=alert]') && !view?.dataset.run)
        reject(Error('blocked'));
      else requestAnimationFrame(ready);
    }
    requestAnimationFrame(ready);
  }),{flows:size.flows,steps:size.steps});
}

export async function measureValidation(size:Load,file:string,smoke:boolean,save:Save) {
  const channel=process.env.CV_BROWSER??'chrome';
  const browser=await chromium.launch({channel});
  const start=performance.now();
  const memory:Memory[]=[];
  const times:Sample[]=[],wall:Sample[]=[];
  let misses=0,faults=0,sequence=0;
  let sampling:Promise<void>|undefined;
  function observe() {
    if(!sampling) sampling=resources(browser).then(r=>{
      memory.push({sample:sequence,elapsedMs:performance.now()-start,...r});
    }).catch(()=>{misses++;}).finally(()=>{sampling=undefined;});
    return sampling;
  }
  const timer=setInterval(observe,200);
  const summary=()=>{
    const peak=(rows:Memory[])=>rows.reduce<number|null>((max,s)=>
      s.rssBytes===null?max:Math.max(max??0,s.rssBytes),null);
    return {channel,browser:browser.version(),misses,faults,operation:report('batch',times),wall,
      peakBatchBytes:peak(memory.filter(s=>s.sample>0)),peakBrowserBytes:peak(memory),
      peakHarnessBytes:process.resourceUsage().maxRSS*1024};
  };
  try {
    const page=await library(browser,()=>{faults++;});
    page.setDefaultTimeout(180000);
    await page.locator('input[type=file][accept=".cvproj"]').setInputFiles(file);
    await click(page,'打开工程');
    await click(page,'独立验证');
    const control=button(page,'全部批验');
    const view=page.getByTestId('validation-summary');
    await view.waitFor();
    assert.equal(await page.getByTestId('validation-row').count(),size.flows);
    assert.equal(await page.locator('[data-testid="validation-row"] [data-status="untested"]').count(),size.flows);
    assert.equal(faults,0);
    let branches=0;
    for(let i=1;i<=(smoke?1:20);i++) {
      sequence=i;
      await observe();
      let ms=0;
      const outcome=await browserSample(browser,async()=>{
        ms=await visibleResult(control,size);
        assert.equal(faults,0);
        branches=Number(await view.getAttribute('data-targets'));
        assert.ok(branches>=size.rules*2);
        assert.ok((await view.innerText()).includes('关键规则缺证'));
        assert.equal(await page.getByTestId('result-step').count(),size.steps);
        assert.equal(await page.locator('[data-testid="result-step"][data-result="pass"]').count(),size.steps);
        const over=page.getByText(/验证记录超出工程容量/);
        assert.equal(await over.count(),size.tier==='large'?1:0);
      },180000);
      wall.push(outcome);
      const visible:Sample=outcome.ok?{ok:true,ms}:outcome;
      times.push(visible);
      await observe();
      save('trial-'+i,{sequence,visible,wall:outcome,branches,flows:size.flows,steps:size.steps});
      if(!outcome.ok) throw Error('batch trial '+i+' failed');
    }
    sequence=0;
    if(size.tier!=='large') {
      const download=page.waitForEvent('download');
      await click(page,'保存工程');
      const bytes=await readFile(await (await download).path());
      const doc=await openEngineering(bytes,studioResources());
      assert.ok(doc.status==='ready');
      const check=await validateProject(doc.project);
      assert.equal(check.flows.length,size.flows);
      assert.equal(check.targets.length,branches);
      assert.ok(check.flows.every(r=>r.status==='pass' && r.record?.rows.length===size.steps &&
        r.record.rows.every(row=>row.result==='pass' && row.checks.length===1)));
      save('readback',{bytes:bytes.length,notes:validationNotes(check)});
    } else {
      // A validation larger than the existing archive budget is view-only.
      assert.equal(await page.getByText('有未保存修改',{exact:true}).count(),0);
    }
    await observe();
    assert.equal(faults,0);
    const result={...summary(),branches,verifiedFlows:size.flows,verifiedSteps:size.steps*size.flows,
      privateCases:0,unproven:branches,storage:size.tier==='large'?'view-only':'saved-and-replayed'};
    save('result',result);
    return result;
  } catch(e) {
    save('incomplete',summary());
    throw e;
  } finally {
    clearInterval(timer);
    await sampling;
    await browser.close();
    save('memory',memory);
  }
}
