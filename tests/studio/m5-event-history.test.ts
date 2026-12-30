import { expect, it } from 'vitest';
import { eventPolicies, sampleEvent, Simulation, type Condition, type VehicleRule } from '@cv/core';
import { diagnoseRules, previewOrder } from '@cv/project';
import { syncRecords } from '../../packages/project/src/order-records';
import { sample, verify } from './m5-orders';

function pair(when:Condition,trigger:'opened'|'press'='opened') {
  const p=sample();
  const first:VehicleRule={id:'first',priority:1,trigger,scope:[trigger==='press'?'stop':'D2'],
    mode:trigger==='press'?'match':'enter',when,hit:[{kind:'request',id:'accessible'}],miss:[]};
  p.rules.logic=[first,{...first,id:'second',mode:'match',when:{kind:'power',on:true},hit:[{kind:'reject',id:'accessible'}]}];
  syncRecords(p);
  return verify(p);
}

it('M4 opening has already cleared the request before arrival. Arrival cannot turn a lamp or request on',()=>{
  for (const when of [
    {kind:'request',id:'ordinary',on:true},
    {kind:'light',id:'driver',on:true},
  ] as const) {
    for (const press of [false,true]) {
      const sim=new Simulation(previewOrder(pair(when)));
      sim.advance(0,[{kind:'press',id:'stop'},{kind:'door',id:'D2',open:true}]);
      if (press) sim.advance(100,[{kind:'press',id:'stop'}]);
      sim.advance(5000);
      expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual([press?'unchanged':'miss','hit']);
    }
  }
});

it('M4 does not create waiting without memory or leave a door-only request active',()=>{
  for (const when of [
    {kind:'waiting',id:'ordinary',on:true},
    {kind:'waiting',id:'open-out2',on:true},
    {kind:'request',id:'open-out3',on:true},
  ] as const) {
    const sim=new Simulation(previewOrder(pair(when,'press')));
    sim.advance(0,[{kind:'press',id:'out2'},{kind:'press',id:'out3'},{kind:'press',id:'stop'}]);
    sim.advance(100,[{kind:'switch',id:'enable',on:true},{kind:'press',id:'stop'}]);
    expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit','miss','hit']);
  }
});

it('still catches a real falling edge at full opening and a pending request with a memory window',()=>{
  const conflict=(p:ReturnType<typeof sample>)=>diagnoseRules(p).some(i=>i.blocking && i.code==='CONFLICT');
  for (const when of [
    {kind:'request',id:'ordinary',on:false},
    {kind:'light',id:'bell',on:false},
  ] as const) {
    const p=pair(when);
    expect(conflict(p)).toBe(false);
    const g=p.rules.groups.find(g=>g.id==='ordinary')!;
    g.at='opened';
    g.clear=['D1'];
    expect(conflict(p)).toBe(false);
    g.clear.push('D2');
    expect(conflict(p)).toBe(true);
  }
  expect(conflict(pair({kind:'waiting',id:'open-out3',on:true},'press'))).toBe(true);
});

it('limits lamp histories to bound, unreleased sources and treats residual lamps separately',()=>{
  const p=pair({kind:'light',id:'bell',on:true},'press');
  const ordinary=p.rules.groups.find(g=>g.id==='ordinary')!;
  const lamp=ordinary.lights.find(l=>l.channel==='bell')!;
  const opposed=(q:typeof p)=>diagnoseRules(q).some(i=>i.code==='CONFLICT' && i.blocking);
  expect(opposed(p)).toBe(true);
  ordinary.lights=ordinary.lights.filter(l=>l!==lamp);
  expect(opposed(p)).toBe(false);
  ordinary.lights.push(lamp);
  ordinary.at='opened';
  for (const r of p.rules.logic) {r.trigger='opened';r.scope=['D2'];}
  expect(opposed(p)).toBe(false);
  lamp.ms=4000;
  lamp.residual=true;
  expect(opposed(p)).toBe(true);
});

it('covers the actual match and enter pairs on each supported trigger without a second evaluator',()=>{
  const p=sample();
  p.rules.groups.find(g=>g.id==='ordinary')!.at='opened';
  const subjects={power:'vehicle',press:'stop',switch:'enable',sensor:'D2',opening:'D2',opened:'D2',closing:'D2',closed:'D2'};
  const conditions:Condition[]=[
    {kind:'power',on:true},{kind:'switch',id:'enable',on:true},{kind:'sensor',id:'D2',on:true},
    {kind:'request',id:'ordinary',on:true},{kind:'light',id:'driver',on:false},
    {kind:'waiting',id:'open-out3',on:true},{kind:'door',id:'D2',phase:'open'},
  ];
  const pairs=Object.entries(subjects).flatMap(([trigger,id])=>conditions.map((when,i)=>{
    const rule:VehicleRule={id:'edge-'+trigger+'-'+i,trigger:trigger as VehicleRule['trigger'],scope:[id],
      mode:'enter',priority:2,when,hit:[{kind:'reject',id:'priority-seat'}],miss:[]};
    const peer:VehicleRule={...rule,id:'any-'+trigger+'-'+i,mode:'match'};
    return {id,rule,peer};
  }));
  p.rules.logic=pairs.flatMap(({rule,peer})=>[rule,peer]);
  syncRecords(p);
  const data=previewOrder(verify(p));
  const sim=new Simulation(data);
  sim.advance(0,[{kind:'press',id:'out3'},{kind:'press',id:'stop'},{kind:'switch',id:'enable',on:true},
    {kind:'sensor',id:'D2',on:true},{kind:'door',id:'D2',open:true}]);
  sim.advance(3000,[{kind:'sensor',id:'D2',on:false},{kind:'door',id:'D2',open:false}]);
  sim.advance(9000,[{kind:'press',id:'stop'},{kind:'power',on:false},{kind:'power',on:true}]);
  const policies=eventPolicies(data.groups,data.retention,data.doors);
  const log=(r:VehicleRule)=>sim.events.filter(e=>e.kind==='rule' && e.subject===r.id);
  for (const {id,rule,peer} of pairs) {
    const table=sampleEvent([rule,peer],id,policies);
    const enter=log(rule),match=log(peer);
    expect(enter.length,rule.id).toBeGreaterThan(0);
    expect(match).toHaveLength(enter.length);
    for (const [i,event] of enter.entries()) {
      expect(match[i]!.parents).toEqual(event.parents);
      expect(table.rows.map(r=>r.branches),rule.id).toContainEqual([event.value,match[i]!.value]);
    }
  }
});
