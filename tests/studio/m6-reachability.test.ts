import { expect, it } from 'vitest';
import { Simulation, type Observation } from '@cv/core';
import { addRequest, applyRulePreset, configureDoor, configurePower, configureRequest, configureRule,
  doorSettings, editCase, makeCase, previewOrder, requestSettings, validateProject, validationTargets, type RuleSettings, type StudioProject } from '@cv/project';
import { eventCount, pressStop, step } from '../../tools/m3-cases';
import { reopen, sample, verify } from './m5-orders';

const power=(on:boolean):Observation=>({kind:'state',test:{kind:'power',on},within:0});
const targets=(p:StudioProject,branch:string)=>validationTargets(p).filter(t=>t.goal.branch===branch);

it('requires a source on both sides of a takeover, including a source operated only by a rule',async()=>{
  const p=sample();
  const d=doorSettings(p,'D1');
  d.takeover=[{from:'manual',to:'outside'},{from:'outside',to:'manual'},{from:'inside',to:'outside'}];
  const setup=configureDoor(p,'D1',d);
  expect(targets(await reopen(verify(setup)),'takeover')).toHaveLength(0);
  const group=addRequest(setup,{zh:'一号门联动',en:'Door 1 request'});
  const unbound=configureRequest(group.project,group.id,{...requestSettings(group.project,group.id),
    operate:{door:'D1',source:'outside'}});
  expect(targets(unbound,'takeover')).toHaveLength(0);
  const q=verify(applyRulePreset(unbound,{title:'一号门车外请求',code:'signal',trigger:'stop',target:group.id}).project);
  const pairs=targets(q,'takeover');
  expect(pairs.map(t=>t.goal)).toEqual([
    expect.objectContaining({from:'manual',to:'outside'}),expect.objectContaining({from:'outside',to:'manual'}),
  ]);
  const c=makeCase(q,pairs[0]!.goal);
  c.sequence.initial.open=['D1'];
  c.sequence.steps=[step('transfer',pressStop,20,{
    kind:'count',target:{event:'takeover',id:'D1',value:'outside'},count:1,scope:'caused',within:0})];
  const item=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(item.status).toBe('pass');
  expect(item.record!.witness[0]).toMatchObject({kind:'takeover',value:'outside',previous:'manual'});
});

it('keeps unused request groups out of lamp and power checks until a command can invoke them',()=>{
  const {project,id}=addRequest(sample(),{zh:'备用信号',en:'Spare signal'});
  const light={channel:'bell',ms:2000,residual:true,retime:false};
  const group=configureRequest(project,id,{...requestSettings(project,id),lights:[light]});
  const spare=configurePower(group,[{kind:'active',id,clock:'freeze',resume:'restore'},
    {kind:'feedback',id,clock:'continue',resume:'restore'}]);
  const shared=(p:StudioProject)=>targets(p,'shared').map(t=>t.goal.rule);
  expect(shared(spare)).toEqual(['driver']);
  expect(targets(spare,'power')).toHaveLength(0);
  const lossOnly=configureRule(spare,{title:'断电时无法建立请求',trigger:'power',scope:['vehicle'],mode:'match',
    when:{kind:'power',on:false},priority:3,noop:true,hit:[{kind:'request',id}],miss:[]}).project;
  expect(targets(lossOnly,'power')).toHaveLength(0);
  expect(shared(lossOnly)).toEqual(['driver']);
  expect(targets(lossOnly,'hit')).toHaveLength(1);
  const bound=applyRulePreset(spare,{title:'备用请求',code:'signal',trigger:'stop',target:id}).project;
  expect(shared(bound).sort()).toEqual(['bell','driver']);
  expect(targets(bound,'power')).toHaveLength(2);
});

it('does not activate a source via an impossible press miss or an unconditionally rejected binding',()=>{
  const group=addRequest(sample(),{zh:'未使用的车外请求',en:'Idle exterior request'});
  const unbound=configureRequest(group.project,group.id,{...requestSettings(group.project,group.id),
    operate:{door:'D1',source:'outside'}});
  let p=unbound;
  for(const door of ['D1','D2']) {
    const d=doorSettings(p,door);
    d.takeover=[{from:'manual',to:'outside'}];
    p=configureDoor(p,door,d);
  }
  const base:RuleSettings={title:'屏蔽车外请求',trigger:'press',scope:['out2'],mode:'match',
    when:{kind:'power',on:true},priority:3,noop:false,
    hit:[{kind:'reject',id:'open-out2'}],miss:[{kind:'request',id:group.id}]};
  const q=configureRule(p,base).project;
  expect(targets(q,'takeover')).toHaveLength(0);
  const sometimes=configureRule(p,{...base,
    when:{kind:'switch',id:'stroller',on:true}}).project;
  expect(targets(sometimes,'takeover').map(t=>t.device)).toEqual(['D1','D2']);
});

it('does not count an explicit door request that always loses arbitration, but keeps its rule branch',async()=>{
  const order=sample(),d=doorSettings(order,'D2');
  d.takeover=[{from:'manual',to:'outside'}];
  const p=configureDoor(order,'D2',d);
  const request:RuleSettings={title:'车外开门',trigger:'press',scope:['out2'],mode:'match',
    when:{kind:'power',on:true},priority:3,noop:true,hit:[{kind:'request',id:'open-out2'}],miss:[]};
  const commanded=configureRule(p,request);
  const block:RuleSettings={...request,title:'车外禁用',priority:4,hit:[{kind:'reject',id:'open-out2'}]};
  const q=await reopen(verify(configureRule(commanded.project,block).project));
  const sim=new Simulation(previewOrder(q));
  sim.advance(0,[{kind:'switch',id:'enable',on:true},{kind:'press',id:'out2'}]);
  expect(sim.events.some(e=>e.kind==='rule' && e.subject===commanded.id && e.value==='hit')).toBe(true);
  expect(sim.events.some(e=>e.kind==='rejected' && e.subject==='open-out2')).toBe(true);
  expect(sim.events.some(e=>e.kind==='accepted' && e.subject==='open-out2')).toBe(false);
  expect(targets(q,'hit').map(t=>t.goal.rule)).toContain(commanded.id);
  expect(targets(q,'takeover')).toHaveLength(0);
  const unrelated=configureRule(q,{...block,title:'普通请求限制',when:{kind:'all',tests:[
    ...['D1','D2','D3'].map(id=>({kind:'door',id,phase:'open'} as const)),
    {kind:'switch',id:'enable',on:true},
  ]},hit:[{kind:'reject',id:'ordinary'}]}).project;
  expect(targets(unrelated,'takeover')).toHaveLength(0);
  const sometimes=configureRule(commanded.project,{...block,when:{kind:'switch',id:'stroller',on:true}}).project;
  expect(targets(sometimes,'takeover')).toHaveLength(1);
});

it('keeps an unconditional rejection of the normal binding even when a peer exceeds the sample budget',()=>{
  const p=sample(),d=doorSettings(p,'D2');
  d.takeover=[{from:'manual',to:'outside'}];
  const q=configureDoor(p,'D2',d);
  const block:RuleSettings={title:'禁止车外开门',trigger:'press',scope:['out2'],mode:'match',
    when:{kind:'power',on:true},priority:3,noop:true,hit:[{kind:'reject',id:'open-out2'}],miss:[]};
  const base=configureRule(q,block).project;
  const wide=configureRule(base,{...block,title:'另一条件',priority:2,when:{kind:'all',tests:[
    ...['D1','D2','D3'].map(id=>({kind:'door',id,phase:'open'} as const)),{kind:'switch',id:'stroller',on:false},
  ]}}).project;
  expect(targets(wide,'takeover')).toHaveLength(0);
});

it('uses the same switching state across competing rules, and respects each trigger subject',()=>{
  const p=sample(),d=doorSettings(p,'D2');
  d.takeover=[{from:'manual',to:'outside'}];
  const bound=configureDoor(p,'D2',d);
  const guard=(on:boolean):RuleSettings=>({title:on?'禁用一':'禁用二',trigger:'press',scope:['out2'],
    mode:'match',when:{kind:'switch',id:'stroller',on},priority:4,noop:true,
    hit:[{kind:'reject',id:'open-out2'}],miss:[]});
  const one=configureRule(bound,guard(true)).project;
  expect(targets(one,'takeover')).toHaveLength(1);
  const both=configureRule(one,guard(false)).project;
  expect(targets(both,'takeover')).toHaveLength(0);
  const another=configureRule(both,{...guard(false),title:'另一个按键',scope:['out2','stop'],priority:2,
    hit:[{kind:'request',id:'open-out2'}]}).project;
  expect(targets(another,'takeover')).toHaveLength(1);
});

it('excludes a condition requiring an unbound request and restores it when a trigger is added',()=>{
  const spare=addRequest(sample(),{zh:'未连接的请求',en:'Unused request'});
  const check=configureRule(spare.project,{title:'检查请求状态',trigger:'press',scope:['out2'],mode:'match',
    when:{kind:'request',id:spare.id,on:true},priority:4,noop:true,hit:[{kind:'reject',id:'open-out2'}],miss:[]});
  const branches=(p:StudioProject)=>validationTargets(p).filter(t=>t.goal.rule===check.id).map(t=>t.goal.branch);
  expect(branches(check.project)).toEqual(['miss']);
  const bound=applyRulePreset(check.project,{title:'绑定备用请求',code:'signal',trigger:'stop',target:spare.id});
  expect(branches(bound.project)).toEqual(['hit','miss']);
});

it('keeps a request and door action with the same steady release edge inseparable',()=>{
  const p=sample();
  const group=requestSettings(p,'open-out2');
  const chair=requestSettings(p,'accessible');
  const q=configureRequest(p,'open-out2',{...group,clear:chair.clear,at:chair.at,
    lights:[{channel:'chair',ms:null,residual:false,retime:false}]});
  expect(targets(q,'shared').map(t=>t.goal.rule)).toEqual(['driver']);
});

it('excludes hold pairs unique to an unconnected closing policy',()=>{
  const p=sample();
  const d=doorSettings(p,'D2');
  d.outside.close={ms:3000,requires:[{id:'enable',on:true}]};
  const enabled=configureDoor(p,'D2',d);
  const count=(v:StudioProject)=>targets(v,'holds').length;
  expect(count(enabled)).toBeGreaterThan(count(p));
  const q=configureRule(enabled,{title:'禁止车外操作',trigger:'press',scope:['out2'],mode:'match',
    when:{kind:'power',on:true},priority:3,noop:true,hit:[{kind:'reject',id:'open-out2'}],miss:[]}).project;
  expect(count(q)).toBe(count(p));
});

it.each(['active','feedback','waiting'] as const)('does not mistake replacement %s for the retained instance on power-up',async kind=>{
  const waiting=kind==='waiting';
  const id=waiting?'open-out3':'ordinary';
  const p=configurePower(sample(),waiting?[{kind:'waiting',id,clock:'freeze',resume:'check'}]:[
    {kind:'active',id,clock:'freeze',resume:'restore'},
    {kind:'feedback',id,clock:'freeze',resume:'restore'},
  ]);
  const q=verify(configureRule(p,{title:'上电另起请求',trigger:'power',scope:['vehicle'],priority:5,
    mode:'match',when:{kind:'power',on:true},hit:[{kind:'request',id}],miss:[],noop:true}).project);
  const row=q.rules.retention.find(r=>r.value.kind===kind)!;
  const c=makeCase(q,{rule:row.id,branch:'power'});
  const present:Observation={kind:'state',test:{kind:waiting?'waiting':'request',id,on:true},within:0};
  c.sequence.steps=[
    step('before-cut',waiting?{kind:'press',id:'out3'}:pressStop,0,present),
    step('power-cut',{kind:'power',on:false},100,power(false)),
    step('restart',{kind:'power',on:true},100,present),
  ];
  const first=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(first.status).toBe('pass');
  c.sequence.steps.splice(2,0,step('cancel-while-off',{kind:'clear'},50,power(false)));
  const replacement=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(replacement.record!.rows.map(r=>r.result)).toEqual(Array(4).fill('pass'));
  expect(replacement.status).toBe('missed');
  expect(replacement.record!.witness).toEqual([]);
});

it('recognizes a continued short request expiring while off, even if another instance starts on return',async()=>{
  const p=configurePower(sample(),[{kind:'active',id:'ordinary',clock:'continue',resume:'restore'}]);
  const q=verify(configureRule(p,{title:'复电后请求',trigger:'power',scope:['vehicle'],priority:5,
    mode:'match',when:{kind:'power',on:true},hit:[{kind:'request',id:'ordinary'}],miss:[],noop:true}).project);
  const c=makeCase(q,targets(q,'power')[0]!.goal);
  c.sequence.initial.open=['D1'];
  c.sequence.steps=[
    step('short-request',pressStop,0,eventCount('accepted','ordinary')),
    step('cut-power',{kind:'power',on:false},100,power(false)),
    step('back-on',{kind:'power',on:true},2000,eventCount('accepted','ordinary')),
  ];
  const item=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(item.status).toBe('pass');
  expect(item.record!.witness.map(e=>e.kind)).toEqual(['power','released','power']);
  expect(item.record!.witness[1]).toMatchObject({value:'elapsed',at:1300});
});
