import { expect, it } from 'vitest';
import { Simulation, type Operation } from '@cv/core';
import {
  addDevice, configureDoor, configureRule, doorSettings, initialChange, previewOrder, relatedDoors, sensorRemoval,
  setInstallation, type StudioProject,
} from '@cv/project';
import { OrderDraft } from '../../apps/studio/src/orders/draft';
import { orbit, reopen, sample, verify } from './m5-orders';

const start = (p:StudioProject)=>new Simulation(previewOrder(verify(p)));
const press = (id:string):Operation=>({kind:'press',id});
const manual = (open=true):Operation=>({kind:'door',id:'D2',open});
const sensor = (on=true):Operation=>({kind:'sensor',id:'D2',on});
const hold = (on=true):Operation=>({kind:'switch',id:'stroller',on});
const enable:Operation={kind:'switch',id:'enable',on:true};

it('G1 TEST-005 measures grant before, at and after expiry, cancellation, manual open, refresh and indefinite memory',async()=>{
  const p=sample();
  const base=doorSettings(p,'D2');
  expect(configureDoor(p,'D2',base)).toBe(p);
  const settings={...base,openingMs:1100,closingMs:1800,outside:{...base.outside,memory:8000}};
  const next=configureDoor(p,'D2',settings);
  expect(()=>previewOrder(next)).toThrow(/待核实/);
  const saved=await reopen(next);
  expect(doorSettings(saved,'D2')).toEqual(settings);
  expect(doorSettings(p,'D2').outside.memory).toBe(0);
  for (const mode of ['none','within','at','after','clear','manual','refresh','no-refresh','until-cancel','cancel-forever']) {
    const indefinite=mode==='until-cancel'||mode==='cancel-forever';
    const q=mode==='none'?p:mode==='refresh'?configureDoor(saved,'D2',{...settings,refresh:['open-out2']}):
      indefinite?configureDoor(p,'D2',{...settings,outside:{...settings.outside,memory:'until-cancel'}}):saved;
    const sim=start(q);
    sim.advance(0,[press('out2')]);
    expect(sim.requests[0]?.due).toBe(mode==='none'?undefined:indefinite?null:8000);
    if (mode==='manual') sim.advance(300,[manual()]);
    if (mode==='clear'||mode==='cancel-forever') sim.advance(500,[{kind:'clear'}]);
    if (mode.endsWith('refresh')) sim.advance(3000,[press('out2')]);
    const t=mode==='at'?8000:mode==='after'||mode.endsWith('refresh')?8001:indefinite?120000:3000;
    sim.advance(t,[enable]);
    expect(sim.requests).toHaveLength(0);
    const success=['within','refresh','until-cancel'].includes(mode);
    expect(sim.door('D2').source).toBe(mode==='manual'?'manual':success?'outside':null);
    if (!success) continue;
    sim.advance(t+7900);
    expect(sim.events.filter(e=>['opened','closing','closed'].includes(e.kind)).map(e=>e.at-t)).toEqual([1100,6100,7900]);
  }
});

it('G2 enforces manual isolation, installed permissions, timing and unique takeover pairs without accepting raw device writes',()=>{
  const p=sample(),d=doorSettings(p,'D2');
  const noBeam=doorSettings(p,'D1');
  for (const bad of [{openingMs:0},{closingMs:1.5},{door:'D1'},{sensor:null},{sensor:{before:false,during:false}},
    {holds:['bad']},{holds:['stroller','stroller']},{takeover:[{from:'inside',to:'inside'}]},
    {takeover:Array(2).fill({from:'manual',to:'outside'})},{manual:{...d.manual,memory:300}},
    {manual:{...d.manual,requires:[{id:'enable',on:true}]}},{refresh:['ordinary']},
    {outside:{...d.outside,close:{ms:3000,requires:[{id:'stroller',on:true},{id:'stroller',on:false}]}}}])
    expect(()=>configureDoor(p,'D2',{...d,...bad} as typeof d)).toThrow();
  expect(()=>configureDoor(p,'D1',{...noBeam,manual:{...noBeam.manual,close:{ms:1200,requires:[]}}})).toThrow(/防夹/);
  expect(()=>configureDoor(setInstallation(p,'enable','unknown'),'D2',{...d,openingMs:1600})).toThrow(/开关/);
  expect(()=>configureDoor(setInstallation(p,'beam-D2','absent'),'D2',{...d,openingMs:1600})).toThrow(/防夹/);
  expect(doorSettings(p,'D2')).toEqual(d);
});

it('G2 keeps source-specific timing, condition and provenance aligned with W2 across edits',async()=>{
  const p=sample(),d=doorSettings(p,'D2');
  const q=configureDoor(p,'D2',{...d,outside:{...d.outside,
    close:{ms:3000,requires:[{id:'enable',on:true}]}}});
  const r=await reopen(q);
  expect(r.sources.records.find(o=>o.owner==='policy-D2' && o.field==='/outside/close/ms'))
    .toMatchObject({reference:5000,checkedValue:3000,state:'pending'});
  expect(doorSettings(r,'D2').inside).toEqual(d.inside);
  expect(doorSettings(r,'D3')).toEqual(doorSettings(p,'D3'));
  const sim=start(r);
  sim.advance(0,[enable,press('out2')]);
  sim.advance(1600,[{...enable,on:false}]);
  expect(sim.holds('D2')).toEqual(['enable']);
  expect(sim.door('D2').due).toBeNull();
  sim.advance(3100,[enable]);
  expect(sim.door('D2').due).toBe(6100);
  sim.advance(4500,[press('out2')]);
  expect(sim.door('D2').due).toBe(7500);
  const manualSim=start(r);
  manualSim.advance(0,[manual()]);
  expect(manualSim.door('D2').source).toBe('manual');
});

it('G2 cancels an installed sensor, all automatic sources and the original obstruction as one reversible edit',async()=>{
  const p=sample();
  const d=doorSettings(p,'D2');
  const auto=configureDoor(p,'D2',{...d,manual:{...d.manual,close:{ms:2000,requires:[]}}});
  const q=initialChange(auto,{...auto.order.initial,obstructed:['D2','D3']});
  const draft=new OrderDraft(q,null);
  const plan=sensorRemoval(q,'D2');
  expect(plan.sources).toEqual(['manual','inside','outside']);
  expect(q.devices.sensors.some(d=>d.door==='D2')).toBe(true);
  draft.edit(plan.next);
  const r=await reopen(draft.project);
  const changed=doorSettings(r,'D2');
  expect([changed.manual.close,changed.inside.close,changed.outside.close,changed.sensor]).toEqual([null,null,null,null]);
  expect(r.order.initial.obstructed).toEqual(['D3']);
  expect(r.studio.removed?.some(s=>s.id==='beam-D2')).toBe(true);
  expect(r.sources.pending).toEqual([]);
  const sim=start(r);
  sim.advance(0,[enable,press('out2')]);sim.advance(90000);
  expect(sim.door('D2').phase).toBe('open');
  expect(()=>sim.advance(90001,[sensor()])).toThrow();
  draft.undo();
  expect(draft.project).toEqual(q);
  draft.redo();
  expect(draft.project).toEqual(plan.next);
  const back=addDevice(r,{role:'obstruction',door:'D2'}).project;
  expect(doorSettings(back,'D2').outside.close).toBeNull();
  expect(previewOrder(verify(back)).doors[1]?.sensor?.before).toBe(true);
  const ref=await orbit(),before=structuredClone(ref);
  const change=sensorRemoval(ref,'centre');
  expect(change.rows.some(r=>r.kind==='Flow')).toBe(true);
  expect(change.next.verification).toEqual(before.verification);
  expect(change.next.scenarios).toEqual(before.scenarios);
  expect(ref).toEqual(before);
});

it('G3 TEST-006 controls manual and conditional timers independently with all holds, a fresh countdown and moving protection',()=>{
  const p=sample(),d=doorSettings(p,'D2');
  const q=configureDoor(p,'D2',{...d,outside:{...d.outside,close:{ms:5000,requires:[{id:'enable',on:true}]}}});
  expect(relatedDoors(q,'stroller')).toEqual(['D2']);
  expect(relatedDoors(q,'enable')).toEqual(['D2','D3']);
  expect(relatedDoors(q,'beam-D3')).toEqual(['D3']);
  const sim=start(q);
  sim.advance(0,[enable,press('out2'),press('out3')]);
  sim.advance(3400,[hold()]);
  sim.advance(9400,[sensor()]);
  expect(sim.holds('D2')).toEqual(['stroller','sensor']);
  sim.advance(11400,[hold(false)]);
  expect(sim.holds('D2')).toEqual(['sensor']);
  sim.advance(13400,[sensor(false)]);
  expect(sim.holds('D2')).toEqual([]);
  expect(sim.door('D2').due).toBe(18400);
  sim.advance(18900,[sensor()]);
  expect(sim.events.filter(e=>e.kind==='closing').map(e=>[e.subject,e.at-1400])).toEqual([['D3',5000],['D2',17000]]);
  expect(sim.position('D2')).toBeCloseTo(5/6);
  expect(sim.door('D2')).toMatchObject({phase:'opening',protected:true,source:'outside'});
});

it('G3 TEST-007 distinguishes last command, controlling source and pre-close versus moving protection',()=>{
  const p=sample(),d=doorSettings(p,'D2');
  for (const allow of [false,true]) {
    const sim=start(configureDoor(p,'D2',{...d,takeover:allow?[{from:'manual',to:'inside'}]:[]}));
    sim.advance(0,[manual()]);
    sim.advance(1800,[enable,press('in2')]);
    expect(sim.door('D2')).toMatchObject({source:allow?'inside':'manual',last:'inside',due:allow?8800:null});
    sim.advance(2300,[manual(false)]);
    sim.advance(2600,[sensor()]);
    expect(sim.door('D2')).toMatchObject({source:allow?'inside':'manual',last:'manual',protected:true});
    sim.advance(3000,[sensor(false)]);
    expect(sim.door('D2').due).toBe(allow?10000:null);
  }
  for (const before of [true,false]) {
    const sim=start(configureDoor(p,'D2',{...d,sensor:{before,during:!before}}));
    sim.advance(0,[manual()]);
    sim.advance(1500,[sensor(),manual(false)]);
    expect(sim.events.some(e=>e.kind==='protection')).toBe(!before);
    expect(sim.door('D2').phase).toBe('open');
  }
});

it('locates a sensor-dependent flow after hardware removal, protects the expected values, and restores a valid preview on reinstallation',async()=>{
  const ref=await orbit();
  const {next}=sensorRemoval(ref,'centre');
  expect(()=>start(next)).toThrow(/care.*防夹/);
  const restored=addDevice(next,{role:'obstruction',door:'centre'}).project;
  expect(start(restored).order.doors[1]?.outside.close).toBeNull();
  expect(restored.verification).toEqual(ref.verification);
  expect(restored.scenarios).toEqual(ref.scenarios);
});

it('G1 changes motion on a readable order with a legacy manual interlock without erasing or adding permits',async()=>{
  const p=sample();
  p.rules.policies.find(r=>r.door==='D2')!.manual.requires=[{id:'stroller',on:true}];
  const {syncRecords}=await import('../../packages/project/src/order-records');
  syncRecords(p);
  const old=await reopen(verify(p));
  const fields=doorSettings(old,'D2');
  const q=configureDoor(old,'D2',{...fields,openingMs:1720});
  const copy=await reopen(verify(q));
  expect(doorSettings(copy,'D2')).toEqual({...fields,openingMs:1720});
  expect(()=>configureDoor(old,'D2',{...fields,manual:{...fields.manual,requires:[]}})).toThrow(/手动/);
  const sim=start(copy);
  sim.advance(0,[enable,manual()]);
  expect(sim.door('D2').phase).toBe('closed');
  sim.advance(100,[hold(),manual()]);
  sim.advance(1820);
  expect(sim.door('D2').phase).toBe('open');
  expect(doorSettings(old,'D2')).toEqual(fields);
});

it('G3 follows a sensor to a different door and through a second rule to a passenger opening request',async()=>{
  const base=sample();
  const downstream=configureRule(base,{title:'前门带动后门',trigger:'opened',scope:['D1'],mode:'match',
    when:{kind:'power',on:true},priority:10,noop:true,hit:[{kind:'request',id:'open-out3'}],miss:[]});
  const changed=configureRule(downstream.project,{title:'中门感应开前门',trigger:'sensor',scope:['D2'],mode:'match',
    when:{kind:'all',tests:[{kind:'sensor',id:'D2',on:true},{kind:'not',test:{kind:'switch',id:'stroller',on:true}}]},
    priority:10,noop:true,hit:[{kind:'open',id:'D1'}],miss:[]});
  const p=await reopen(verify(changed.project));
  const sim=start(p);
  sim.advance(0,[enable,sensor()]);
  expect(sim.door('D1').phase).toBe('opening');
  sim.advance(doorSettings(p,'D1').openingMs);
  expect(sim.door('D3')).toMatchObject({phase:'opening',source:'outside'});
  expect(relatedDoors(p,'beam-D2')).toEqual(['D1','D2','D3']);
  expect(relatedDoors(p,'stroller')).toEqual(['D1','D2','D3']);
  expect(relatedDoors(p,'beam-D3')).toEqual(['D3']);
  expect(relatedDoors(base,'beam-D2')).toEqual(['D2']);
});

it('G3 includes a possible miss action but keeps the sensor event separate from holds on the same door',()=>{
  const {project}=configureRule(sample(),{title:'中门解除触发',trigger:'sensor',scope:['D2'],mode:'match',
    when:{kind:'sensor',id:'D2',on:true},priority:10,noop:false,
    hit:[{kind:'request',id:'ordinary'}],miss:[{kind:'open',id:'D1'}]});
  const sim=start(project);
  sim.advance(0,[sensor()]);
  expect(sim.door('D1').phase).toBe('closed');
  sim.advance(100,[sensor(false)]);
  expect(sim.door('D1').phase).toBe('opening');
  expect(relatedDoors(project,'beam-D2')).toEqual(['D1','D2']);
  expect(relatedDoors(project,'stroller')).toEqual(['D2']);
  expect(relatedDoors(project,'enable')).toEqual(['D2','D3']);
});
