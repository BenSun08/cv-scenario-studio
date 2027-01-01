import { expect, it } from 'vitest';
import { Simulation, type DemoFlow } from '@cv/core';
import { DemoRun, inspect, replay } from '@cv/scenario';
import { changeLayout, copySequence, editSequence, moveStep, previewOrder, reconnect, referenceOrder, removeSequence, sequenceOrder } from '@cv/project';
import { OrderDraft } from '../../apps/studio/src/orders/draft';
import { eventCount, flow, lampDuration, out2, pressStop, regressionCase, silent, step } from '../../tools/m3-cases';
import { reopen, sample, verify } from './m5-orders';

it('does not pass silence or an already true state on a missing or unrelated press', () => {
  const sim = new Simulation(previewOrder(sample()));
  const s = step('two',pressStop,0,silent,{kind:'state',test:{kind:'power',on:true},within:0});
  sim.advance(0,[out2]);
  sim.advance(1000);
  for (const command of [null,'c1','c2']) for (const check of [0,1]) {
    const row = {step:s.id,command,at:0,start:0,checks:[],result:'pending' as const};
    expect(inspect(sim,row,s,{row:0,check,end:1000})?.reason).toBe('missing');
  }
});

it('keeps incomplete recorded steps editable across save without making a customer or a passing result', async () => {
  const p=sample();
  const draft=flow(previewOrder(p),[step('one',pressStop,0)]);
  draft.initial.open=['D1'];
  draft.related=['S01'];
  const result=await reopen(editSequence(p,draft));
  expect(result.scenarios.flows[0]).toEqual(draft);
  expect(result.order.initial).toEqual(p.order.initial);
  expect(()=>previewOrder(result)).toThrow(/预期/);
  const complete:DemoFlow={...draft,steps:[step('one',pressStop,0,lampDuration('bell',1300)),step('two',pressStop,800,silent)]};
  const ready=await reopen(editSequence(result,complete));
  const o=sequenceOrder(ready,draft.id);
  expect(o.flows[0]).toEqual(complete);
  const run=new DemoRun(o,draft.id);
  expect(run.engine.door('D1').phase).toBe('open');
  run.advance(1300);
  expect(run.rows.map(r=>r.result)).toEqual(['pass','pending']);
  run.advance(1800);
  expect(run.summary.pass).toBe(2);
  run.restoreBefore(1);
  expect([run.now,run.rows[0]?.result,run.history[0]?.state.rows.length]).toEqual([800,'pending',2]);
  run.advance(1800);
  expect(run.summary.pass).toBe(2);
  expect(run.engine.events.filter(e=>e.kind==='pressed')).toHaveLength(2);
  run.engine.reset();
  expect(run.engine.door('D1').phase).toBe('closed');
  run.restart();
  expect(run.engine.door('D1').phase).toBe('open');
  expect(p.scenarios.flows).toEqual([]);
});

it('copies internal start links, protects dependencies on sort/delete, supports undo and independent inherited selection', async()=>{
  const p=sample();
  const a=regressionCase('R2').flows[0]!;
  const b=copySequence(a);
  const from=b.steps.at(-1)!.checks[0]!.expect;
  expect(from.kind==='duration' && from.fromStep).toBe(b.steps[2]!.id);
  const q=editSequence(editSequence(p,a),b);
  const draft=new OrderDraft(q,null);
  expect(()=>editSequence(q,moveStep(a,2,4))).toThrow(/起点/);
  expect(()=>editSequence(q,{...a,steps:a.steps.filter((_,i)=>i!==2)})).toThrow(/起点/);
  draft.edit(editSequence(q,moveStep(a,0,1)));
  expect(draft.project.scenarios.flows[0]?.steps[1]?.id).toBe('blocked');
  draft.undo();
  expect(draft.project.scenarios.flows).toEqual([a,b]);
  const linked=verify(referenceOrder(await reopen(q),'LINK-6',[b.id]));
  expect(linked.scenarios.selected).toEqual([]);
  expect(linked.scenarios.flows).toHaveLength(1);
  expect(sequenceOrder(linked,linked.scenarios.flows[0]!.id).flows).toHaveLength(1);
  expect(linked.scenarios.selected).toEqual([]);
  expect((await reopen(removeSequence(q,b.id))).scenarios.flows).toEqual([a]);
});

it('reports 3 s against a handwritten 5 s after changes to the order and step',async()=>{
  const p=sample();
  const f=regressionCase('R2').flows[0]!;
  const original=editSequence(p,f);
  const changed=structuredClone(original);
  changed.rules.policies[1]!.outside.close!.ms=3000;
  const revised=structuredClone(f);
  revised.steps[0]!.timing={kind:'delay',ms:1700};
  const q=await reopen(editSequence(changed,revised));
  const result=replay(sequenceOrder(q,f.id),f.id,'batch');
  expect(result.rows.at(-1)?.checks[0]).toMatchObject({actual:3000,reason:'early'});
  expect(q.scenarios.flows[0]?.steps.at(-1)?.checks).toEqual(f.steps.at(-1)?.checks);
  expect(q.scenarios.flows[0]?.steps.at(-1)?.checks[0]?.expect).toMatchObject({ms:5000,tolerance:120});
});

it('rejects out of range timings, dangling targets, unachievable waits and insufficient observation periods',()=>{
  const p=sample();
  const action=step('one',pressStop,0,eventCount('pressed','stop'));
  const base=flow(previewOrder(p),[action]);
  for(const bad of [
    {...base,intervalMs:0},
    {...base,steps:[step('one',pressStop,-1,silent)]},
    {...base,steps:[step('one',{kind:'press',id:'gone'},0,silent)]},
    {...base,steps:[{...action,timing:{kind:'wait',test:{kind:'power',on:true},stableMs:501,limitMs:500}}]},
    {...base,steps:[step('one',pressStop,0,{kind:'duration',start:{event:'on',id:'bell'},end:{event:'off',id:'bell'},scope:'caused',within:1200,ms:1300,tolerance:50})]},
  ]) expect(()=>editSequence(p,bad as DemoFlow)).toThrow();
});

it('TEST-003 reopens broken links to a removed door, repairs only the affected command and restores the exact prior link on undo',async()=>{
  const base=sample();
  const f=flow(previewOrder(base),[step('last-open',{kind:'door',id:'D3',open:true},0,eventCount('opened','D3',1,1600))]);
  const p=editSequence(base,f);
  const changed=changeLayout(p,'solo-2',[{from:'D1',to:0},{from:'D2',to:1}]);
  const doc=await reopen(changed);
  const command=doc.sources.pending.find(r=>r.owner==='last-open')!;
  const observation=doc.sources.pending.find(r=>r.owner==='last-open-expect-0')!;
  expect([command.target,observation.target]).toEqual(['D3','D3']);
  expect(()=>sequenceOrder(doc,f.id)).toThrow();
  const draft=new OrderDraft(doc,null);
  draft.edit(reconnect(doc,command,'D2'));
  expect(draft.project.sources.pending).toContainEqual(observation);
  draft.edit(reconnect(draft.project,observation,'D2'));
  const repaired=await reopen(draft.project);
  expect(repaired.scenarios.flows[0]?.steps[0]?.command).toMatchObject({id:'D2'});
  expect(repaired.scenarios.flows[0]?.steps[0]?.checks[0]?.expect).toMatchObject({target:{id:'D2'},within:1600});
  draft.undo();draft.undo();
  expect(draft.project.scenarios).toEqual(doc.scenarios);
  expect(draft.project.scenarios.flows).toEqual(p.scenarios.flows);
  expect(draft.project.sources).toEqual(doc.sources);
});
