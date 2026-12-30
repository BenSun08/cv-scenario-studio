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

function lampPair(request:boolean,lamp:boolean,channel='bell') {
  const p=pair({kind:'request',id:'ordinary',on:request},'press');
  for (const r of p.rules.logic) r.scope=['access'];
  p.rules.logic[1]!.when={kind:'light',id:channel,on:lamp};
  syncRecords(p);
  return verify(p);
}

it('M4 keeps an attached lamp correlated with its sole active owner at an unrelated press',()=>{
  for (const on of [false,true]) {
    const sim=new Simulation(previewOrder(lampPair(on,!on)));
    sim.advance(0,[{kind:'press',id:'access'}]);
    sim.advance(100,[{kind:'press',id:'stop'},{kind:'press',id:'access'}]);
    sim.advance(200,[{kind:'door',id:'D1',open:true},{kind:'press',id:'access'}]);
    expect(sim.events.filter(e=>e.kind==='intent').map(e=>e.subject))
      .toEqual(on?['second','first','second']:['first','second','first']);
  }
});

it('recognizes alternate owners, timed endings, retained requests and residual lamps as distinct witnesses',()=>{
  const blocks=(p:ReturnType<typeof sample>)=>diagnoseRules(p).some(i=>i.blocking && i.code==='CONFLICT');
  for (const on of [true,false]) expect(blocks(lampPair(on,on))).toBe(true);
  const shared=lampPair(false,true,'driver');
  expect(blocks(shared)).toBe(true);
  const detached=lampPair(false,true);
  const lamp=detached.rules.groups.find(g=>g.id==='ordinary')!.lights[0]!;
  lamp.ms=1000;
  expect(blocks(detached)).toBe(false);
  lamp.residual=true;
  expect(blocks(detached)).toBe(true);
  const expired=lampPair(true,false);
  expired.rules.groups.find(g=>g.id==='ordinary')!.lights[0]!.ms=1000;
  expect(blocks(expired)).toBe(true);
  const retained=lampPair(true,false);
  retained.rules.retention=[{id:'keep-ordinary',value:{kind:'active',id:'ordinary',clock:'freeze',resume:'restore'}}];
  expect(blocks(retained)).toBe(true);
});

it('M4 cannot have a lit bell with a dark driver indicator when every bell demand also requires the driver',()=>{
  const p=lampPair(false,true);
  p.rules.logic[0]!.when={kind:'light',id:'driver',on:false};
  syncRecords(p);
  const sim=new Simulation(previewOrder(verify(p)));
  sim.advance(0,[{kind:'press',id:'stop'},{kind:'press',id:'access'}]);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit']);
});

it('arbitrates hit, miss and unchanged using both correlated snapshots on release',()=>{
  const p=lampPair(false,true);
  p.rules.groups.find(g=>g.id==='ordinary')!.at='opened';
  for (const r of p.rules.logic) {r.trigger='opened';r.scope=['D2'];r.mode='enter';}
  const a=p.rules.logic[0]!, b=p.rules.logic[1]!;
  // An active request turning off and a lamp remaining on cannot both occur.
  expect(diagnoseRules(p).some(i=>i.blocking)).toBe(false);
  b.when={kind:'light',id:'bell',on:false};
  expect(diagnoseRules(p).some(i=>i.blocking)).toBe(true);
  a.when={kind:'request',id:'ordinary',on:true};
  a.miss=a.hit;
  expect(diagnoseRules(p).some(i=>i.blocking)).toBe(true);
});

function atDoor(trigger:VehicleRule['trigger'],when:Condition) {
  const p=pair(when,'press');
  for (const r of p.rules.logic) {
    r.trigger=trigger;
    r.scope=[trigger==='press'?'stop':trigger==='switch'?'enable':'D2'];
  }
  syncRecords(p);
  return verify(p);
}

it('M4 will not close against an active hold or an installed obstruction interlock',()=>{
  for (const trigger of ['closing','closed'] as const) for (const when of [
    {kind:'sensor',id:'D2',on:true},
    {kind:'switch',id:'stroller',on:true},
  ] as const) {
    const sim=new Simulation(previewOrder(atDoor(trigger,when)));
    sim.advance(0,[{kind:'door',id:'D2',open:true}]);
    sim.advance(3000,[when,{kind:'door',id:'D2',open:false}]);
    sim.advance(7000,[{...when,on:false},{kind:'door',id:'D2',open:false}]);
    sim.advance(12000);
    expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit']);
  }
});

it('M4 consumes waiting requests on permission before any subsequent press',()=>{
  const condition:Condition={kind:'all',tests:[
    {kind:'waiting',id:'open-out3',on:true},{kind:'switch',id:'enable',on:true},
  ]};
  const sim=new Simulation(previewOrder(atDoor('press',condition)));
  sim.advance(0,[{kind:'press',id:'out3'},{kind:'press',id:'stop'}]);
  sim.advance(10,[{kind:'switch',id:'enable',on:true},{kind:'press',id:'stop'}]);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit','miss','hit']);
});

it('checks the switch itself before reevaluation and distinguishes paused requests and partial sensor coverage',()=>{
  const conflict=(p:ReturnType<typeof sample>)=>diagnoseRules(p).some(i=>i.blocking && i.code==='CONFLICT');
  const waiting:Condition={kind:'all',tests:[
    {kind:'waiting',id:'open-out3',on:true},{kind:'switch',id:'enable',on:true},
  ]};
  expect(conflict(atDoor('switch',waiting))).toBe(true);
  const p=atDoor('press',waiting);
  p.rules.retention=[{id:'paused',value:{kind:'waiting',id:'open-out3',clock:'freeze',resume:'wait'}}];
  expect(conflict(p)).toBe(true);
  const sensor:Condition={kind:'sensor',id:'D2',on:true};
  for (const trigger of ['closing','closed'] as const) {
    const q=atDoor(trigger,sensor);
    q.rules.policies.find(d=>d.door==='D2')!.sensor![trigger==='closing'?'before':'during']=false;
    expect(conflict(q)).toBe(true);
    const unlocked=atDoor(trigger,{kind:'switch',id:'stroller',on:true});
    unlocked.rules.policies.find(d=>d.door==='D2')!.holds=[];
    expect(conflict(unlocked)).toBe(true);
  }
});
