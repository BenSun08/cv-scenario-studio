import assert from 'node:assert/strict';
import type { Frame, Locator, Page } from '@playwright/test';
import { openEngineering, type StudioProject } from '../packages/project/src/engineering';
import type { Load } from './customer-load';
import { measuredMembers } from './order-load';
import type { studioResources } from './resource-catalog';

export const rulePhases=['edit','decision','impact','confirm','matrix','preview','response'] as const;
export type RulePhase=typeof rulePhases[number];
type Run=(phase:RulePhase,action:()=>Promise<number|void>)=>Promise<void>;

export function checkRuleResult(p:StudioProject,size:Load) {
  const {tier,axis,...counts}=size;
  assert.equal(p.order.id,'SCALE-'+tier+'-'+axis);
  assert.deepEqual(measuredMembers(p),counts);
  const fitted=tier==='large' && axis==='all'?100:Math.min(size.devices,size.bytes/100000);
  assert.equal(p.studio.profiles?.filter(row=>row.face?.asset).length,fitted);
  assert.equal(p.rules.logic.find(r=>r.id==='rule-0')?.priority,901);
  assert.equal(p.studio.ruleInfo?.find(i=>i.owner==='rule-0')?.revision,1);
  assert.equal(p.sources.records.find(r=>r.owner==='rule-0'&&!r.field)?.state,'verified');
  assert.ok(p.studio.recheck?.includes('run-0'));
  assert.equal(p.rules.policies[1]!.outside.close!.ms,5000);
  assert.deepEqual(p.order.initial,{power:true,on:[],open:[],obstructed:[]});
}

export async function verifyRuleSave(size:Load,bytes:Uint8Array,catalog:ReturnType<typeof studioResources>) {
  const doc=await openEngineering(bytes,catalog);
  assert.ok(doc.status==='ready' && doc.sourceFormat===4);
  assert.equal(doc.project.manifest.workingSave,1);
  assert.deepEqual(doc.project.studio.history,['load-original']);
  checkRuleResult(doc.project,size);
}

// A frame can have a visible layout box and still be below the Studio
// viewport. Check clipping through both documents before accepting a sample.
async function onScreen(target:Locator) {
  const ratio=await target.evaluate(el=>new Promise<number>(done=>{
    const observer=new IntersectionObserver(entries=>{
      observer.disconnect();
      done(entries[0]!.intersectionRatio);
    });
    observer.observe(el);
  }));
  assert.ok(ratio>=.95,'Feedback outside the visible player');
}

// Start at the real input event and stop only when the expected result
// has been rendered across two animation frames. Keep protocol wall time
// separately. A click that would already pass before the action is invalid.
async function timeInteraction(control:Locator,phase:Exclude<RulePhase,'preview'>) {
  await control.scrollIntoViewIfNeeded();
  return control.evaluate((node,phase)=>new Promise<number>((done,fail)=>{
    function visible(selector:string,phrase?:string) {
      const el=document.querySelector<HTMLElement>(selector);
      if (!el || !el.offsetWidth || !el.offsetHeight) return false;
      const rect=el.getBoundingClientRect();
      if (!el.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2))) return false;
      if (el instanceof HTMLInputElement) return el.value===phrase && !el.disabled;
      return !phrase || el.innerText.includes(phrase);
    }
    function correct() {
      switch(phase) {
        case 'edit':return visible('[aria-label="互斥优先级"]','901');
        case 'decision':return visible('[data-testid="rule-table"]','婴儿车');
        case 'impact':return visible('dialog[aria-label="变更影响"] .reference-intro h2','更新规则') &&
          visible('dialog[aria-label="变更影响"] .impact-list > div');
        case 'confirm':return visible('[data-testid="rule-summary"]','优先级 901') && !document.querySelector('dialog[open]');
        case 'matrix':return visible('[aria-label="2 号门车外延时（秒）"]','5');
        case 'response':return visible('.driver-lamp[data-lit="true"]');
      }
    }
    if (correct()) return fail(new Error('Stale sample'));
    const start=performance.now();
    if (phase==='edit') {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(node,'901');
      node.dispatchEvent(new Event('input',{bubbles:true}));
    } else (node as HTMLElement).click();
    let seen=false;
    function frame() {
      const ok=correct();
      if (ok && seen) done(performance.now()-start);
      else if (performance.now()-start>90000) fail(new Error('Missing visible feedback'));
      else {seen=ok;requestAnimationFrame(frame);}
    }
    requestAnimationFrame(frame);
  }),phase);
}

export async function editRule(page:Page,run:Run) {
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  const click=(name:string)=>button(name).click();
  await click('业务规则');
  await page.locator('button[data-rule-id="rule-0"]').click();
  await click('编辑规则');
  const priority=page.getByLabel('互斥优先级',{exact:true});
  assert.equal(await priority.inputValue(),'0');
  await run('edit',()=>timeInteraction(priority,'edit'));
  await run('decision',()=>timeInteraction(button('展开判定表'),'decision'));
  await run('impact',()=>timeInteraction(button('核对规则'),'impact'));
  await run('confirm',()=>timeInteraction(button('确认变更'),'confirm'));
  await run('matrix',()=>timeInteraction(button('参数矩阵'),'matrix'));
  await click('来源核实');
  await click('批量核实');
  await page.getByLabel('核实依据',{exact:true}).fill('合成规模 · 规则优先级');
  await click('确认所选');
  await click('试演与反查');
}

export async function ruleCycle(page:Page,run:Run) {
  await editRule(page,run);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  let guest:Frame;
  let scene:Locator;
  await run('preview',async()=>{
    await button('开始试演').evaluate(el=>(el as HTMLButtonElement).click());
    const trial=page.getByTestId('trial-state');
    await trial.filter({hasText:/^(试演中|试演不可用)$/}).waitFor();
    assert.equal(await trial.innerText(),'试演中');

    // Keep the actual player frame for the whole sample. Resolving the
    // large srcdoc repeatedly is expensive and can target a later trial.
    const frames=page.mainFrame().childFrames();
    assert.equal(frames.length,1);
    assert.equal(await page.locator('iframe[title="正式播放器试演"][srcdoc]').count(),1);
    guest=frames[0]!;
    scene=guest.locator('[data-scene="S01"]');
    await scene.waitFor();
    await scene.scrollIntoViewIfNeeded();
    await onScreen(scene);
    assert.ok(await scene.isEnabled() && await guest.locator('.driver-lamp[data-lit="false"]').isVisible());
  });
  await run('response',async()=>{
    // A scene selection failure belongs to this sample. The visible
    // response clock still starts with the key event in timeInteraction.
    await scene.click();
    const key=guest.locator('.passenger-key[data-id="stop"]');
    await key.waitFor();
    assert.equal(await scene.getAttribute('aria-pressed'),'true');
    assert.ok(await key.isEnabled());
    const elapsed=await timeInteraction(key,'response');
    await onScreen(guest.locator('.driver-lamp[data-lit="true"]'));
    await page.getByTestId('current-demands').getByText('普通下车请求',{exact:false}).first().waitFor();
    return elapsed;
  });
  await button('关闭试演').click();
}
