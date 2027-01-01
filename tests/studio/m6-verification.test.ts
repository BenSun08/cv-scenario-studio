import { expect, it } from 'vitest';
import type { Operation, Observation } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import { configurePower, copyCase, editCase, editSequence, makeCase, previewOrder, referenceOrder, removeCase, validateProject,
  validationTargets, type StudioProject } from '@cv/project';
import { eventCount, flow, lampDuration, pressStop, silent, step } from '../../tools/m3-cases';
import { zeroDemo as onlyHolds, tenFlows } from '../../tools/m6-examples';
import { orbit, reopen, sample, verify } from './m5-orders';

const door='D2';
const obstruct=(on:boolean):Operation=>({kind:'sensor',id:door,on});
const stroller=(on:boolean):Operation=>({kind:'switch',id:'stroller',on});
const timer=(count:number):Observation=>({kind:'count',count,target:{event:'timer',id:door,value:5000},within:0,scope:'caused'});
const state=(on:boolean):Observation=>({kind:'state',test:{kind:'power',on},within:0});

function holds(p:StudioProject,sensorFirst:boolean) {
  const t=validationTargets(p).find(t=>t.goal.branch==='holds' && (t.goal.first.kind==='sensor')===sensorFirst)!;
  const c=makeCase(p,t.goal);
  c.sequence.initial.on=['enable'];
  const id=sensorFirst?'sense':'mode';
  c.sequence.steps=[
    step(id+'-press',{kind:'press',id:'out2'},0,eventCount('opened',door,1,1400)),
    step(id+'-hold',stroller(true),1600,timer(0)),
    step(id+'-block',obstruct(true),100,timer(0)),
    step(id+'-first',sensorFirst?obstruct(false):stroller(false),500,timer(0)),
    step(id+'-last',sensorFirst?stroller(false):obstruct(false),500,timer(1),eventCount('closing',door,1,5000)),
  ];
  return c;
}

it('keeps ten playable demonstrations and records each abnormal step before and after correction',async()=>{
  const original=tenFlows();
  expect(previewOrder(original).flows).toHaveLength(10);
  const report=await validateProject(original,'all');
  expect(report.flows.map(r=>r.status)).toEqual([
    'pass','difference','timeout','pass','pass','timeout','pass','difference','pass','pass',
  ]);
  expect(report.flows.flatMap(r=>r.record!.rows).filter(r=>r.result==='difference')).toHaveLength(4);
  const fixed=await validateProject(tenFlows(true),'all');
  expect(fixed.flows.map(r=>r.status)).toEqual(Array(10).fill('pass'));
});

it('TEST-016 distinguishes zero, one and both release orders without exporting a single test command',async()=>{
  const p=onlyHolds();
  const original=previewOrder(p);
  expect(original.flows).toHaveLength(0);
  expect(validationTargets(p).map(t=>t.goal.branch)).toEqual(['holds','holds']);
  const missing=await validateProject(p);
  expect(missing.targets.map(t=>t.status)).toEqual(['missing','missing']);
  expect(missing.covered).toBe(false);
  const a=holds(p,true);
  const draft=editCase(p,makeCase(p,validationTargets(p)[1]!.goal));
  expect(previewOrder(await reopen(draft))).toEqual(original);
  expect((await validateProject(draft,'all')).cases[0]?.status).toBe('blocked');
  const q=editCase(p,a);
  expect((await validateProject(q)).cases[0]?.status).toBe('untested');
  const one=await validateProject(q,'all');
  expect(one.cases[0]?.status).toBe('pass');
  expect(one.covered).toBe(false);
  const both=await validateProject(editCase(await reopen(one.project),holds(q,false)),'all');
  expect(both.targets.map(t=>t.status)).toEqual(['pass','pass']);
  expect(both.covered).toBe(true);
  const complete=await reopen(both.project);
  expect((await validateProject(complete)).covered).toBe(true);
  expect(previewOrder(complete)).toEqual(original);
  const old=structuredClone(complete);
  old.rules.policies[1]!.outside.close!.ms=4000;
  expect((await validateProject(old)).cases.map(r=>r.status)).toEqual(['stale','stale']);
  const edited=structuredClone(complete.verification.cases[0]!);
  edited.sequence.steps[4]!.checks[0]!.expect=timer(0);
  const changed=editCase(complete,edited);
  expect(previewOrder(changed)).toEqual(original);
  expect((await validateProject(changed)).cases.map(r=>r.status)).toEqual(['stale','pass']);
  expect((await validateProject(changed,[a.id])).cases.map(r=>r.status)).toEqual(['difference','pass']);
  const tampered=structuredClone(complete);
  tampered.verification.records![0]!.rows[0]!.checks[0]!.actual=888;
  expect((await validateProject(tampered)).covered).toBe(false);
  const ref=referenceOrder(complete,'NEW-TEST');
  expect(ref.verification.records?.length??0).toBe(0);
  expect((await validateProject(verify(ref),'all')).covered).toBe(true);
});

it('requires a real target hit even when every authored check passed, and keeps independent case copies',async()=>{
  const p=onlyHolds();
  const a=holds(p,true);
  a.sequence.steps=holds(p,false).sequence.steps;
  const q=editCase(p,a);
  const result=await validateProject(q,'all');
  expect(result.cases[0]!.status).toBe('missed');
  expect(result.cases[0]!.record!.rows.every(r=>r.result==='pass')).toBe(true);
  const b=copyCase(a);
  const duplicated=await reopen(editCase(q,b));
  expect(b.id).not.toBe(a.id);
  expect(b.sequence.steps[0]!.id).not.toBe(a.sequence.steps[0]!.id);
  expect(removeCase(duplicated,a.id).verification.cases).toEqual([b]);
  const short=holds(p,true);
  short.sequence.steps=[step('only-power',{kind:'power',on:true},0,state(true))];
  expect((await validateProject(editCase(p,short),'all')).cases[0]!.status).toBe('missed');
});

it('isolates initial states, collects all differences and preserves timeouts and later uncovered observations',async()=>{
  const p=sample();
  const o=previewOrder(p);
  const a=flow(o,[step('first',pressStop,0,lampDuration('bell',1700)),step('second',pressStop,800,eventCount('ring','ordinary'))],'differences');
  a.initial.open=['D1'];
  const b=flow(o,[step('wait',pressStop,0,silent),step('later',pressStop,800,silent)],'unreached');
  b.steps[0]!.timing={kind:'wait',limitMs:8000,stableMs:0,test:{kind:'door',id:'D1',phase:'open'}};
  const d=flow(o,[step('empty',pressStop,0)],'draft');
  const e=flow(o,[step('fresh',pressStop,0,eventCount('accepted','ordinary'))],'valid');
  const q=[a,b,d,e].reduce((q,f)=>editSequence(q,f),p);
  const r=await validateProject(q,'all');
  expect(r.flows.map(f=>f.status)).toEqual(['difference','timeout','blocked','pass']);
  expect(r.flows[0]!.record!.rows.map(v=>v.result)).toEqual(['difference','difference']);
  expect(r.flows[1]!.record!.rows.map(v=>[v.result,v.command])).toEqual([['timeout',null],['uncovered',null]]);
  expect(r.flows[3]!.record!.rows[0]!.at).toBe(0);
  expect((await validateProject(await reopen(r.project))).flows.map(f=>f.status)).toEqual(r.flows.map(f=>f.status));
  e.steps[0]!.timing={kind:'delay',ms:100};
  expect((await validateProject(editSequence(r.project,e))).flows.map(f=>f.status)).toEqual(['difference','timeout','blocked','stale']);
  const run=new DemoRun(o,b);
  run.advance(8000);
  run.advance(18000);
  run.skip();
  run.advance(8799);
  expect(run.engine.trace().commands).toHaveLength(0);
  run.advance(8800);
  expect(run.engine.trace().commands.map(c=>c.at)).toEqual([8800]);
  expect(run.timeouts).toHaveLength(1);
});

it('reruns M3 hit and miss cases via external commands with the same candidate, including a private-only edit',async()=>{
  const p=await orbit();
  const o=previewOrder(p);
  const report=await validateProject(p,'all');
  expect(report.cases.map(r=>r.status)).toEqual(['pass','pass']);
  expect(report.cases.map(r=>r.record!.witness[0]?.value)).toEqual(['hit','miss']);
  const c=report.project.verification.cases[0]!;
  const run=new DemoRun(o,c.sequence);
  expect(run.engine.order).toEqual(o);
  expect(run.engine.order.flows.map(f=>f.id)).not.toContain(c.sequence.id);
  const copy=structuredClone(c);
  copy.sequence.steps[0]!.timing={kind:'delay',ms:101};
  const q=editCase(report.project,copy);
  expect(previewOrder(q)).toEqual(o);
  expect((await validateProject(q)).cases.map(c=>c.status)).toEqual(['stale','pass']);
});

it('demands independent evidence of shared STOP, retaining the other demand and a real takeover',async()=>{
  const p=sample();
  p.rules.policies[1]!.takeover=[{from:'manual',to:'outside'}];
  const targets=validationTargets(p);
  const shared=makeCase(p,targets.find(t=>t.goal.branch==='shared' && t.goal.rule==='driver')!.goal);
  shared.sequence.steps=[
    step('first',pressStop,0,eventCount('accepted','ordinary')),
    step('second',{kind:'press',id:'access'},10,eventCount('accepted','accessible')),
    step('release',{kind:'door',id:'D1',open:true},10,{kind:'state',test:{kind:'light',id:'driver',on:true},within:0}),
  ];
  const take=makeCase(p,targets.find(t=>t.goal.branch==='takeover')!.goal);
  take.sequence.initial.on=['enable'];
  take.sequence.initial.open=['D2'];
  take.sequence.steps=[
    step('take',{kind:'press',id:'out2'},0,{kind:'count',target:{event:'takeover',id:'D2',value:'outside'},count:1,scope:'caused',within:0}),
  ];
  const report=await validateProject(editCase(editCase(p,shared),take),'all');
  expect(report.cases.map(c=>c.status)).toEqual(['pass','pass']);
  expect(report.cases[0]!.record!.witness.map(e=>e.kind)).toEqual(['demand','demand','released','withdraw']);
  expect(report.cases[1]!.record!.witness[0]).toMatchObject({subject:'D2',kind:'takeover',previous:'manual',value:'outside'});
  shared.sequence.steps[2]=step('release',{kind:'clear'},10,{kind:'state',test:{kind:'light',id:'driver',on:false},within:0});
  expect((await validateProject(editCase(p,shared),'all')).cases[0]?.status).toBe('missed');
  const reuse=makeCase(p,take,shared.sequence);
  expect(reuse.sequence.steps.map(s=>s.command)).toEqual(shared.sequence.steps.map(s=>s.command));
  expect(reuse.sequence.steps.every(s=>s.checks.length===0)).toBe(true);
});

it('does not credit an unrelated ignition cycle or repeated input as proof of retained state',async()=>{
  const p=verify(configurePower(sample(),[
    {kind:'switch',id:'enable',clock:'freeze',resume:'restore'},
    {kind:'active',id:'ordinary',clock:'freeze',resume:'restore'},
    {kind:'feedback',id:'ordinary',clock:'freeze',resume:'restore'},
  ]));
  const goals=validationTargets(p).filter(t=>t.goal.branch==='power');
  expect(goals).toHaveLength(3);
  for(const t of goals) {
    const c=makeCase(p,t.goal);
    c.sequence.steps=[
      step('power-off',{kind:'power',on:false},50,state(false)),step('power-on',{kind:'power',on:true},100,state(true)),
    ];
    expect((await validateProject(editCase(p,c),'all')).cases[0]!.status).toBe('missed');
    c.sequence.initial.on=['enable'];
    c.sequence.steps.unshift(step('stop-now',pressStop,0,eventCount('accepted','ordinary')));
    c.sequence.steps[2]!.checks.push({id:'restored',name:{zh:'复位后仍有效',en:'Retained'},expect:{
      kind:'state',test:{kind:'light',id:'driver',on:true},within:0}});
    const item=(await validateProject(editCase(p,c),'all')).cases[0]!;
    expect(item.status).toBe('pass');
    expect(item.record!.witness.slice(0,2).map(e=>e.value)).toEqual([false,true]);
    c.sequence.steps.splice(1,1);
    expect((await validateProject(editCase(p,c),'all')).cases[0]!.status).toBe('missed');
  }
});

it('keeps evidence tied to the relevant selection and shows stale rows when shared input is unresolved',async()=>{
  const p=tenFlows();
  const a=holds(p,true);
  const q=(await validateProject(editCase(p,a),'all')).project;
  const deselected=structuredClone(q);
  deselected.scenarios.selected.shift();
  const view=await validateProject(deselected);
  expect(view.flows[0]!.status).toBe('stale');
  expect(view.flows[1]!.status).toBe('difference');
  expect(view.cases[0]!.status).toBe('stale');
  const blocked=structuredClone(q);
  blocked.sources.records.find(r=>r.owner==='D2')!.state='pending';
  const failed=await validateProject(blocked,'all');
  expect(failed.project).toBe(blocked);
  expect(failed.covered).toBe(false);
  expect(failed.flows.every(f=>f.status==='stale'&&f.error.includes('待核实'))).toBe(true);
  expect(failed.cases[0]!.status).toBe('stale');
});

it('requires every attached case to pass and keeps references distinct even for repeated trials of the same branch',async()=>{
  const p=onlyHolds();
  const pass=holds(p,true);
  const missed=copyCase(pass);
  missed.sequence.steps=[step('unrelated',{kind:'power',on:true},0,state(true))];
  const q=editCase(editCase(editCase(p,pass),holds(p,false)),missed);
  const r=await validateProject(q,'all');
  expect(r.covered).toBe(false);
  expect(r.targets.find(t=>t.cases.length===2)?.status).toBe('missed');
});

it('checks the exact stored ZIP budget before attaching evidence to an editable order',async()=>{
  const {encodedSize}=await import('../../packages/project/src/engineering-zip');
  const {encodeEngineering}=await import('@cv/project');
  const {sampleResources}=await import('../../tools/resource-catalog');
  const report=await validateProject(tenFlows(),'all');
  const encoded=await encodeEngineering(report.project,sampleResources());
  expect(encodedSize(report.project)).toBe(encoded.byteLength);
});

it('only asks for independent lamp withdrawal where the groups can be cleared separately',()=>{
  const p=sample();
  const shared=()=>validationTargets(p).filter(t=>t.goal.branch==='shared').map(t=>t.goal.rule).sort();
  expect(shared()).toEqual(['driver']);
  // The two wheelchair lamp bindings normally clear together at D2.
  p.rules.groups.find(g=>g.id==='boarding')!.at='opened';
  expect(shared()).toEqual(['chair','driver','pram-light']);
});

it.each(['freeze','continue'] as const)('observes waiting memory with %s clock across power loss and excludes clearing while off',async clock=>{
  const p=verify(configurePower(sample(),[{kind:'waiting',id:'open-out3',clock,resume:'check'}]));
  const c=makeCase(p,validationTargets(p).find(t=>t.goal.branch==='power')!.goal);
  const frozen=clock==='freeze';
  const waiting=(on:boolean):Observation=>({kind:'state',test:{kind:'waiting',id:'open-out3',on},within:0});
  c.sequence.steps=[
    step('queue',{kind:'press',id:'out3'},0,waiting(true)),
    step('power-off',{kind:'power',on:false},3000,state(false)),
    step('power-on',{kind:'power',on:true},6000,waiting(frozen)),
  ];
  const r=(await validateProject(editCase(p,c),'all')).cases[0]!;
  expect(r.status).toBe('pass');
  expect(r.record!.witness.some(e=>e.kind==='expired')).toBe(!frozen);
  c.sequence.steps.splice(2,0,step('clear-off',{kind:'clear'},200,waiting(false)));
  expect((await validateProject(editCase(p,c),'all')).cases[0]?.status).toBe('missed');
});

it.each(['wait','check'] as const)('requires a real in-motion door for the %s power policy',async resume=>{
  const p=verify(configurePower(sample(),[{kind:'door',id:'D2',clock:'freeze',resume}]));
  const c=makeCase(p,validationTargets(p).find(t=>t.goal.branch==='power')!.goal);
  c.sequence.steps=[
    step('power-off',{kind:'power',on:false},600,state(false)),
    step('power-on',{kind:'power',on:true},2000,{kind:'state',test:{kind:'door',id:'D2',phase:resume==='wait'?'stopped':'opening'},within:0}),
  ];
  expect((await validateProject(editCase(p,c),'all')).cases[0]?.status).toBe('missed');
  c.sequence.steps.unshift(step('driver-open',{kind:'door',id:'D2',open:true},0,{kind:'state',test:{kind:'door',id:'D2',phase:'opening'},within:0}));
  expect((await validateProject(editCase(p,c),'all')).cases[0]?.status).toBe('pass');
});

it('generates local reproduction coordinates without engineering text, IDs, fault strings or archived claims',async()=>{
  const {validationNotes}=await import('@cv/project');
  const p=tenFlows();
  p.order.note='internal material';
  const report=await validateProject(p,'all');
  report.flows[1]!.error='sensitive path';
  const notes=validationNotes(report);
  expect(notes.flows[1]?.steps.map(s=>s.result)).toEqual(['difference','difference']);
  expect(notes.flows[2]?.steps.map(s=>[s.at,s.result])).toEqual([[8000,'timeout'],[8000,'uncovered']]);
  expect(notes.missing).toBe(2);
  const text=JSON.stringify(notes);
  for(const secret of ['internal material','sensitive path','DEMO-ARCH-001','out2','batch-2','开门与下车请求',p.manifest.snapshot])
    expect(text).not.toContain(secret);
  const revised=structuredClone(report.project);
  revised.scenarios.flows[1]!.steps[0]!.name.en='redraft';
  const after=validationNotes(await validateProject(revised));
  expect(after.flows[1]).toMatchObject({status:'stale',steps:[]});
});
