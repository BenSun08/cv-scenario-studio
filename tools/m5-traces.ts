import assert from 'node:assert/strict';
import { byId, type Initial } from '@cv/core';
import { describeBranches, previewOrder, replayPath, reviewFlow, type StudioProject, type TrialStep } from '@cv/project';

function trace(p:StudioProject,steps:TrialStep[],initial:Initial=p.order.initial) {
  const {sim,visits}=replayPath(p,initial,steps).current;
  return {initial,steps,trace:sim.trace(),visits};
}
type Route=ReturnType<typeof trace>;
function evidence(p:StudioProject,paths:Record<string,Route>) {
  const seen=new Set(Object.values(paths).flatMap(path=>path.visits.map(v=>v.rule+':'+v.branch)));
  const branches=describeBranches(p).map(b=>({...b,observed:seen.has(b.key)}));
  return {order:p.order.id,manifest:p.manifest,rules:p.rules.logic,versions:p.studio.ruleInfo??[],paths,branches};
}

export function checkRevision(base:StudioProject,p:StudioProject,renamed=false) {
  const expected=structuredClone(previewOrder(base));
  assert.equal(expected.id,'ORBIT-417');
  const close=byId(expected.doors,'centre').outside.close!;
  assert.equal(close.ms,4100);
  close.ms=3000;
  assert.deepEqual(previewOrder(p),expected);
  for (const field of ['scenarios','translations','verification'] as const) assert.deepEqual(p[field],base[field]);
  if (renamed) {
    const info=p.studio.ruleInfo;
    assert.equal(info?.length,1);
    assert.equal(info[0]!.owner,'tail-permission');
    assert.equal(info[0]!.title,'M5-TAIL');
    assert.equal(info[0]!.revision,1);
    assert.ok(p.studio.recheck?.includes('case-tail-miss'));
  }
  assert.ok(p.studio.recheck?.includes('retry-centre'));
  const before=reviewFlow(base,'release');
  const after=reviewFlow(p,'release');
  assert.ok(before.rows.every(row=>row.result==='pass'));
  const early=after.rows.find(r=>r.step==='retry-centre');
  assert.equal(early?.result,'difference');
  assert.equal(early.checks.find(c=>c.reason==='early')?.actual,3000);
  const permission=trace(p,[
    {at:0,action:{kind:'press',id:'tail-pad'}},
    {at:1200,action:{kind:'switch',id:'release-key',on:true}},
    {at:1500,action:{kind:'press',id:'tail-pad'}},
  ]);
  assert.deepEqual(permission.visits.map(v=>v.branch),['miss','hit']);
  assert.deepEqual(permission.trace.events.filter(e=>e.kind==='opening').map(e=>[e.subject,e.at]),[['tail',1500]]);
  return {...evidence(p,{permission}),original:base.manifest,before,after};
}

export function checkDemo(base:StudioProject,p:StudioProject) {
  assert.equal(base.manifest.id,p.manifest.id);
  assert.ok(p.studio.history.includes(base.manifest.snapshot));
  const order=previewOrder(p);
  assert.equal(order.id,'DEMO-ARCH-001');
  assert.equal(order.layout,'solo-3');
  assert.equal(byId(previewOrder(base).doors,'D2').outside.close?.ms,5000);
  const rear=byId(order.doors,'D3');
  assert.equal(rear.outside.memory,8000);
  assert.equal(rear.holds.length,2);
  assert.ok(rear.holds.includes('stroller'));
  const clock=(id:string,ms:number)=>{
    const path=trace(p,[{at:0,action:{kind:'press',id}},{at:10000}]);
    const times=path.trace.events.filter(e=>e.subject==='D2' && ['opened','closing'].includes(e.kind));
    assert.deepEqual(times.map(e=>[e.kind,e.at]),[['opened',1400],['closing',1400+ms]]);
    return path;
  };
  const outside=clock('out2',3000);
  assert.deepEqual(outside.visits.map(v=>v.branch),['hit']);
  const inside=clock('in2',7000);
  const denied=trace(p,[{at:0,action:{kind:'switch',id:'enable',on:false}},{at:100,action:{kind:'press',id:'out2'}}]);
  assert.deepEqual(denied.visits.map(v=>v.branch),['miss']);
  assert.ok(!denied.trace.events.some(e=>e.kind==='opening'));
  const combo=trace(p,[{at:0,action:{kind:'press',id:'combo'}},{at:16000}]);
  const lamps=combo.trace.events.filter(e=>e.kind==='withdraw' && (e.value==='chair' || e.value==='pram-light'));
  assert.deepEqual(lamps.map(e=>[e.value,e.at]),[['chair',12000],['pram-light',15000]]);
  return {...evidence(p,{outside,inside,denied,combo}),original:base.manifest};
}
