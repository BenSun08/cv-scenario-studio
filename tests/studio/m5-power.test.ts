import { expect, it } from 'vitest';
import { Simulation, type Operation } from '@cv/core';
import {
  configureDoor, configurePower, configureRequest, doorSettings, powerIssues, powerSettings,
  previewOrder, referenceOrder, requestSettings, setInstallation, type Retention, type StudioProject,
} from '@cv/project';
import { syncRecords } from '../../packages/project/src/order-records';
import { orbit, reopen, sample, verify } from './m5-orders';

const power = (on:boolean):Operation=>({kind:'power',on});
const open:Operation={kind:'door',id:'D2',open:true};
const enable:Operation={kind:'switch',id:'enable',on:true};
const press = (id:string):Operation=>({kind:'press',id});
const run = (p:StudioProject)=>new Simulation(previewOrder(verify(p)));
const saved:Retention={kind:'waiting',id:'open-out3',clock:'freeze',resume:'check'};

it('TEST-008 distinguishes clearing, expiry, frozen permission checks, wait, and clearing while off',async()=>{
  const p=sample();
  for (const which of ['default','continue','freeze','wait','clear']) {
    const q=which==='default'?p:configurePower(p,[{...saved,clock:which==='continue'?'continue':'freeze',
      resume:which==='wait'?'wait':'check'}]);
    const sim=run(await reopen(q));
    sim.advance(0,[press('out3')]);
    sim.advance(3000,[power(false)]);
    if (which==='clear') sim.advance(3500,[{kind:'clear'}]);
    sim.advance(9000);
    expect(sim.power).toBe(false);
    expect(sim.channels).toEqual([]);
    expect(sim.door('D3').phase).toBe('closed');
    expect(sim.requests.map(r=>r.remaining)).toEqual(which==='freeze'||which==='wait'?[5000]:[]);
    expect(sim.events.filter(e=>e.kind==='expired').map(e=>e.at)).toEqual(which==='continue'?[8000]:[]);
    sim.advance(9000,[enable,power(true)]);
    expect(sim.door('D3').phase).toBe(which==='freeze'?'opening':'closed');
    if (which==='wait') {
      expect(sim.requests[0]?.due).toBe(14000);
      sim.advance(9500,[press('out3')]);
      expect(sim.door('D3').phase).toBe('opening');
    }
  }
  const frozen=configurePower(p,[saved]);
  expect(()=>previewOrder(frozen)).toThrow(/待核实/);
  expect(configurePower(frozen,powerSettings(frozen))).toBe(frozen);
  expect(powerSettings(configurePower(frozen,[]))).toEqual([]);
  expect(powerSettings(p)).toEqual([]);
});

it('G3 powers down to a stationary door, retains only specified switches, feedback, requests and timers',()=>{
  const p=sample();
  const req=requestSettings(p,'ordinary');
  req.lights[0]!.ms=2200;
  const seed=configureRequest(p,'ordinary',req);
  const q=configurePower(seed,[
    {kind:'active',id:'ordinary',clock:'continue',resume:'restore'},
    {kind:'feedback',id:'ordinary',clock:'freeze',resume:'restore'},
    {kind:'door',id:'D2',clock:'freeze',resume:'check'},
    {kind:'switch',id:'enable',clock:'freeze',resume:'restore'},
  ]);
  for (const kept of [false,true]) {
    const sim=run(kept?q:seed);
    sim.advance(0,[enable,open,press('stop')]);
    sim.advance(400,[power(false)]);
    sim.advance(7400);
    expect(sim.ringing).toBe(false);
    expect(sim.channels).toEqual([]);
    expect(sim.position('D2')).toBeCloseTo(400/1400);
    expect(sim.door('D2').phase).toBe('stopped');
    expect(sim.switches.includes('enable')).toBe(kept);
    sim.advance(7400,[power(true)]);
    expect(sim.channels.includes('bell')).toBe(kept);
    sim.advance(8400);
    expect(sim.door('D2').phase).toBe(kept?'open':'stopped');
    sim.advance(9200);
    expect(sim.channels.includes('bell')).toBe(false);
    expect(sim.channels.includes('driver')).toBe(kept);
  }
});

it('G3 locates missing dependencies, clocks, duplicate targets and unsupported restoration before mutation',()=>{
  const p=sample();
  for (const [raw,why] of [
    [[{...saved,clock:undefined}],/clock/], [[{...saved,resume:undefined}],/resume/],
    [[{...saved,kind:'feedback',id:'ordinary',resume:'restore'}],/活动请求/],
    [[{...saved,id:'open-out2'}],/记忆/],[[{...saved,id:'missing'}],/请求/],
    [[{...saved,resume:'restore'}],/上电/],[[saved,saved],/重复/],
    [[{...saved,kind:'door',id:'enable'}],/门/],
    [[{...saved,kind:'switch',id:'enable',resume:'check'}],/上电/],
    [[{...saved,kind:'active',id:'open-out2',resume:'restore'}],/执行/],
  ] as const) expect(()=>configurePower(p,raw as unknown as Retention[])).toThrow(why);
  const unknown=setInstallation(p,'enable','unknown');
  expect(()=>configurePower(unknown,[{kind:'switch',id:'enable',clock:'freeze',resume:'restore'}])).toThrow(/开关/);
  const kept=configurePower(p,[saved]);
  const d=doorSettings(kept,'D3');
  expect(()=>configureDoor(kept,'D3',{...d,outside:{...d.outside,memory:0}})).toThrow(/断电保留/);
  const invalid=structuredClone(kept);
  invalid.rules.policies[2]!.outside.memory=0;
  expect(powerIssues(invalid).join()).toMatch(/open-out3.*记忆/);
  expect(()=>previewOrder(verify(invalid))).toThrow(/open-out3/);
  expect(p.rules.retention).toEqual([]);
});

it('G3 retains an existing ORBIT power policy identity through edits, source verification, remap and exchange',async()=>{
  const p=await orbit();
  const prior=structuredClone(p);
  const q=configurePower(p,[{...powerSettings(p)[0]!,clock:'continue'}]);
  expect(q.rules.retention[0]?.id).toBe(p.rules.retention[0]?.id);
  expect(q.studio.recheck?.length).toBeGreaterThan(0);
  expect(q.verification).toEqual(prior.verification);
  const restored=await reopen(referenceOrder(verify(q),'PWR-EXCHANGE'));
  const target=restored.studio.mapping!.find(m=>m.from==='joint-pad-call')!.to;
  expect(powerSettings(restored)).toEqual([{...saved,id:target,clock:'continue'}]);
  expect(run(restored).order.retention[0]?.id).toBe(target);
  expect(p).toEqual(prior);
});

it('M4 keeps a finite residual demand across power loss even after the door-only request has ended',async()=>{
  for (const clock of ['freeze','continue'] as const) {
    const p=sample();
    const group=p.rules.groups.find(g=>g.id==='open-out2')!;
    group.lights=[{id:'outside-light',channel:'bell',ms:4000,residual:true,retime:false}];
    p.rules.retention=[
      {id:'active-row',value:{id:group.id,kind:'active',clock:'freeze',resume:'restore'}},
      {id:'feedback-row',value:{id:group.id,kind:'feedback',clock,resume:'restore'}},
    ];
    syncRecords(p);
    const saved=await reopen(verify(p));
    const sim=new Simulation(previewOrder(saved));
    sim.advance(0,[{kind:'switch',id:'enable',on:true},{kind:'press',id:'out2'}]);
    expect(sim.requests).toHaveLength(0);
    expect(sim.channels).toEqual(['bell']);
    sim.advance(1000,[{kind:'power',on:false}]);
    expect(sim.channels).toEqual([]);
    sim.advance(6000,[{kind:'power',on:true}]);
    expect(sim.requests).toHaveLength(0);
    expect(sim.channels).toEqual(clock==='freeze'?['bell']:[]);
    sim.advance(8999);
    expect(sim.channels).toEqual(clock==='freeze'?['bell']:[]);
    sim.advance(9000);
    expect(sim.channels).toEqual([]);
  }
});

it('allows an active dependency for residual light retention, without allowing request-bound light or a missing dependency',()=>{
  const p=sample(),id='open-out2';
  const request=requestSettings(p,id);
  const lamp={channel:'bell',ms:4000,residual:true,retime:false};
  const set=(residual:boolean)=>configureRequest(p,id,{...request,lights:[{...lamp,residual}]});
  const active:Retention={id,kind:'active',clock:'freeze',resume:'restore'};
  const feedback:Retention={...active,kind:'feedback'};
  expect(()=>configurePower(set(false),[active,feedback])).toThrow(/执行/);
  expect(()=>configurePower(set(true),[feedback])).toThrow(/活动请求/);
  const kept=configurePower(set(true),[active,feedback]);
  expect(powerSettings(kept)).toEqual([active,feedback]);
  expect(previewOrder(verify(kept)).retention).toEqual([active,feedback]);
});
