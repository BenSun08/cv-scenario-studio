import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { openEngineering } from '../packages/project/src/engineering';
import type { Load } from './customer-load';
import { measuredMembers } from './order-load';
import { library } from './order-performance';
import { studioResources } from './resource-catalog';
import { editRule } from './rule-performance';

// A boundary check on the original M4 fixture, outside the playable series.
// Both refusals must retain the edit, and undo must allow a verified save.
export async function verifyPressure(size:Load,file:string) {
  const browser=await chromium.launch({channel:process.env.CV_BROWSER??'chrome'});
  let faults=0,downloads=0;
  const timings:Record<string,number|void>={};
  try {
    const page=await library(browser,()=>{faults++;});
    page.on('download',()=>{downloads++;});
    const click=(name:string)=>page.getByRole('button',{name,exact:true}).click();
    await page.locator('input[accept=".cvproj"]').setInputFiles(file);
    await click('打开工程');
    await editRule(page,async (phase,measure)=>{timings[phase]=await measure();});
    await click('开始试演');
    await page.getByRole('alert').filter({hasText:'64,000,000'}).waitFor();
    assert.equal(await page.locator('iframe').count(),0);
    await click('保存工程');
    await page.getByRole('alert').filter({hasText:'128 MiB'}).waitFor();
    assert.equal(downloads,0);
    await click('业务规则');
    const summary=page.getByTestId('rule-summary');
    assert.match(await summary.innerText(),/优先级 901/);
    await click('撤销');
    await click('撤销');
    assert.match(await summary.innerText(),/优先级 0\b/);
    const download=page.waitForEvent('download');
    await click('保存工程');
    const bytes=await readFile(await (await download).path());
    const doc=await openEngineering(bytes,studioResources());
    assert.ok(doc.status==='ready' && doc.sourceFormat===4);
    const {tier,axis,...counts}=size;
    assert.equal(doc.project.order.id,'SCALE-'+tier+'-'+axis);
    assert.equal(doc.project.manifest.workingSave,1);
    assert.equal(doc.project.rules.logic[0]?.priority,0);
    assert.equal(doc.project.studio.profiles?.filter(x=>x.face?.asset).length,500);
    assert.deepEqual(measuredMembers(doc.project),counts);
    assert.equal(downloads,1);
    assert.equal(faults,0);
    return {browser:browser.version(),timings,preview:'blocked',save:'blocked',recoveredBytes:bytes.length,downloads,faults};
  } finally {await browser.close();}
}
