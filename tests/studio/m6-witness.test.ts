import { expect, it } from 'vitest';
import type { Observation } from '@cv/core';
import { applyRulePreset, configureDoor, configurePower, configureRequest, configureRule, doorSettings, editCase, makeCase,
  requestSettings, ruleSettings, validateProject, validationTargets, type StudioProject } from '@cv/project';
import { eventCount, out2, pressStop, step } from '../../tools/m3-cases';
import { reopen, sample, verify } from './m5-orders';

const lamp=(id:string,on:boolean):Observation=>({kind:'state',test:{kind:'light',id,on},within:0});

function doorLamp(p:StudioProject,id:string,channel:string,residual:boolean) {
  return configureRequest(p,id,{...requestSettings(p,id),
    lights:[{channel,ms:1500,residual,retime:false}]});
}

it('requires two suppliers that can coexist after acceptance, even with finite lamp settings',async()=>{
  const p=sample();
  const plain=requestSettings(p,'ordinary');
  const base=configureRequest(p,'ordinary',{...plain,lights:plain.lights.filter(l=>l.channel!=='bell')});
  const shared=(q:StudioProject)=>validationTargets(q).some(t=>t.goal.branch==='shared' && t.goal.rule==='bell');
  const immediate=verify(doorLamp(doorLamp(base,'open-out2','bell',false),'open-out3','bell',false));
  expect(shared(await reopen(immediate))).toBe(false);
  const single=doorLamp(immediate,'open-out2','bell',true);
  expect(shared(single)).toBe(false);
  const q=verify(doorLamp(single,'open-out3','bell',true));
  expect(shared(q)).toBe(true);
  const c=makeCase(q,{rule:'bell',branch:'shared'});
  c.sequence.initial.on=['enable'];
  c.sequence.steps=[
    step('open-front-door',out2,0,lamp('bell',true)),
    step('open-rear-door',{kind:'press',id:'out3'},200,lamp('bell',true)),
    step('later',null,1300,lamp('bell',true)),
  ];
  expect((await validateProject(editCase(q,c),'all')).cases[0]!.status).toBe('pass');
});

it('cannot cover a real shared channel using a momentary door-only demand',async()=>{
  const p=verify(doorLamp(sample(),'open-out2','driver',false));
  const c=makeCase(p,{rule:'driver',branch:'shared'});
  c.sequence.initial.on=['enable'];
  c.sequence.steps=[
    step('rider',{kind:'press',id:'priority'},0,lamp('driver',true)),
    step('door',out2,100,lamp('driver',true)),
  ];
  const result=(await validateProject(editCase(p,c),'all')).cases[0]!;
  expect(result.record!.rows.map(r=>r.result)).toEqual(['pass','pass']);
  expect(result.status).toBe('missed');
});

it('asks for waiting evidence only when memory has a condition to wait for',()=>{
  const p=sample();
  const settings=doorSettings(p,'D3');
  settings.outside.requires=[];
  const id='open-out3';
  const q=configurePower(configureDoor(p,'D3',settings),[{kind:'waiting',id,clock:'freeze',resume:'check'}]);
  const waiting=(v:StudioProject)=>validationTargets(v).filter(t=>t.goal.branch==='power');
  expect(waiting(q)).toHaveLength(0);
  const g=requestSettings(q,id);
  expect(waiting(configureRequest(q,id,{...g,requires:[{id:'enable',on:true}]}))).toHaveLength(1);
});

function timedDriver(id:string,ms:number,p:StudioProject) {
  const group=requestSettings(p,id);
  const lights=group.lights.map(l=>l.channel==='driver'?{...l,ms,residual:true}:l);
  return configureRequest(p,id,{...group,lights});
}

it('proves the first independent timed withdrawal but rejects coincident expiry and a forced clear',async()=>{
  const p=verify(timedDriver('accessible',1000,timedDriver('ordinary',1000,sample())));
  const c=makeCase(p,{rule:'driver',branch:'shared'});
  const run=async (offset:number,clear=false)=>{
    c.sequence.steps=[
      step('start-a',pressStop,0,eventCount('accepted','ordinary')),
      step('start-b',{kind:'press',id:'access'},offset,eventCount('accepted','accessible')),
      step('observe',clear?{kind:'clear'}:null,clear?200:1000-offset,lamp('driver',!clear && offset>0)),
    ];
    return (await validateProject(editCase(p,c),'all')).cases[0]!;
  };
  const timed=await run(200);
  expect(timed.status).toBe('pass');
  expect(timed.record!.witness.map(e=>[e.kind,e.at])).toEqual([['demand',0],['demand',200],['withdraw',1000]]);
  expect((await run(0)).status).toBe('missed');
  expect((await run(200,true)).status).toBe('missed');
});

it.each(['door','timer'] as const)('observes shared survival after a %s withdrawal before a same-tick clear',async cause=>{
  const p=cause==='door'?sample():verify(timedDriver('ordinary',1000,sample()));
  const c=makeCase(p,{rule:'driver',branch:'shared'});
  c.sequence.steps=[
    step('first',pressStop,0,lamp('driver',true)),
    step('second',{kind:'press',id:'access'},10,lamp('driver',true)),
    step('one-left',cause==='door'?{kind:'door',id:'D1',open:true}:null,990,lamp('driver',true)),
    step('cleanup',{kind:'clear'},0,lamp('driver',false)),
  ];
  const result=(await validateProject(editCase(p,c),'all')).cases[0]!;
  expect(result.record!.rows.map(r=>r.result)).toEqual(['pass','pass','pass','pass']);
  expect(result.status).toBe('pass');
  expect(result.record!.witness.at(-1)).toMatchObject({kind:'withdraw',at:1000});
});

it('tracks the retimed demand, including finite lamps on groups with one common clear edge',async()=>{
  let p=sample();
  for(const id of ['ordinary','accessible']) {
    const g=requestSettings(p,id);
    p=configureRequest(p,id,{...g,at:'opening',clear:['D1'],repeat:{...g.repeat,retime:true},
      lights:g.lights.map(l=>l.channel==='driver'?{...l,ms:1000,retime:true,residual:false}:l)});
  }
  const c=makeCase(p,{rule:'driver',branch:'shared'});
  c.sequence.steps=[
    step('first',pressStop,0,lamp('driver',true)),
    step('again',pressStop,100,eventCount('repeat','ordinary')),
    step('other',{kind:'press',id:'access'},100,eventCount('accepted','accessible')),
    step('check',null,900,lamp('driver',true)),
  ];
  const item=(await validateProject(editCase(verify(p),c),'all')).cases[0]!;
  expect(item.status).toBe('pass');
  expect(item.record!.witness.map(e=>[e.kind,e.at])).toEqual([
    ['demand',0],['retime',100],['demand',200],['withdraw',1100],
  ]);
});

it.each(['freeze','continue'] as const)('proves an immediate request through its residual feedback (%s)',async clock=>{
  const id='open-out2',p=sample();
  const configured=configureRequest(p,id,{...requestSettings(p,id),
    lights:[{channel:'bell',ms:4000,residual:true,retime:false}]});
  const q=verify(configurePower(configured,[
    {kind:'active',id,clock:'freeze',resume:'restore'},
    {kind:'feedback',id,clock,resume:'restore'},
  ]));
  const goals=validationTargets(q).filter(t=>t.goal.branch==='power');
  const feedback=q.rules.retention.find(r=>r.value.kind==='feedback')!;
  const c=makeCase(q,{branch:'power',rule:feedback.id});
  c.sequence.initial.on=['enable'];
  c.sequence.steps=[
    step('begin',out2,0,lamp('bell',true)),
    step('cut',{kind:'power',on:false},1000,lamp('bell',false)),
    step('restore',{kind:'power',on:true},5000,lamp('bell',clock==='freeze')),
  ];
  const result=await validateProject(editCase(q,c),'all');
  const item=result.cases[0]!;
  expect(item.status).toBe('pass');
  expect(goals.map(t=>t.goal.rule)).toEqual([feedback.id]);
  expect(item.record!.witness.map(e=>e.kind)).toEqual(clock==='freeze'?['power','power']:['power','withdraw','power']);
  expect((await validateProject(await reopen(result.project))).cases[0]!.status).toBe('pass');
  c.sequence.steps.splice(2,0,step('cancel',{kind:'clear'},500,lamp('bell',false)));
  expect((await validateProject(editCase(q,c),'all')).cases[0]!.status).toBe('missed');
});

it.each(['standard','lamp','tone','gap'] as const)('proves the original owner expired while its %s feedback was frozen',async mode=>{
  const id='ordinary',p=sample(),g=requestSettings(p,id);
  if(mode==='lamp') g.sound=null;
  if(mode==='tone'||mode==='gap') {
    g.lights=[];
    g.sound={count:2,ms:300,gapMs:200,overlap:'restart'};
  }
  const q=verify(configurePower(configureRequest(p,id,g),[
    {kind:'active',id,clock:'continue',resume:'restore'},
    {kind:'feedback',id,clock:'freeze',resume:'restore'},
  ]));
  const feedback=q.rules.retention.find(r=>r.value.kind==='feedback')!;
  const c=makeCase(q,{branch:'power',rule:feedback.id});
  c.sequence.initial.open=['D1'];
  const cut=mode==='gap'?400:100;
  c.sequence.steps=[
    step('start',pressStop,0,eventCount('accepted',id)),
    step('cut',{kind:'power',on:false},cut,lamp('driver',false)),
    step('return',{kind:'power',on:true},2100-cut,{kind:'state',test:{kind:'request',id,on:false},within:0}),
  ];
  const result=await validateProject(editCase(q,c),'all');
  const item=result.cases[0]!;
  expect(item.record!.rows.map(r=>r.result)).toEqual(['pass','pass','pass']);
  expect(item.status).toBe('pass');
  expect(item.record!.witness).toContainEqual(expect.objectContaining({
    kind:'released',subject:id,at:1300,value:'elapsed',
  }));
  if(mode==='lamp') expect(item.record!.witness.map(e=>e.kind)).toEqual(['power','released','withdraw','power']);
  expect((await validateProject(await reopen(result.project))).cases[0]!.status).toBe('pass');
  c.sequence.steps.splice(2,0,step('forced',{kind:'clear'},100,lamp('driver',false)));
  const cleared=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(cleared.record!.rows.every(r=>r.result==='pass')).toBe(true);
  expect(cleared.status).toBe('missed');
});

it('cannot use an expired request as evidence for a residual lamp cleared after the expiry',async()=>{
  const id='ordinary',p=sample();
  const q=verify(configurePower(configureRequest(p,id,{...requestSettings(p,id),sound:null,
    lights:[{channel:'driver',ms:5000,residual:true,retime:false}]}),[
    {kind:'active',id,clock:'continue',resume:'restore'},
    {kind:'feedback',id,clock:'freeze',resume:'restore'},
  ]));
  const c=makeCase(q,{branch:'power',rule:q.rules.retention.find(r=>r.value.kind==='feedback')!.id});
  c.sequence.initial.open=['D1'];
  c.sequence.steps=[
    step('begin',pressStop,0,lamp('driver',true)),
    step('cut',{kind:'power',on:false},100,lamp('driver',false)),
    step('cancel',{kind:'clear'},1500,lamp('driver',false)),
    step('return',{kind:'power',on:true},500,lamp('driver',false)),
  ];
  const item=(await validateProject(editCase(q,c),'all')).cases[0]!;
  expect(item.record!.rows.every(r=>r.result==='pass')).toBe(true);
  expect(item.status).toBe('missed');
});

it('requires only reachable signal branches and still demands a real hit with passing expectations',async()=>{
  const {id,project}=applyRulePreset(sample(),{code:'signal',title:'停车请求',trigger:'stop',target:'ordinary'});
  const p=verify(project);
  const branches=(candidate:StudioProject)=>validationTargets(candidate).filter(t=>t.goal.rule===id).map(t=>t.goal.branch);
  expect(branches(p)).toEqual(['hit']);
  const c=makeCase(p,{rule:id,branch:'hit'});
  c.sequence.steps=[step('signal',pressStop,0,eventCount('accepted','ordinary'))];
  const result=await validateProject(editCase(p,c),'all');
  expect(result.cases[0]!.status).toBe('pass');
  expect(result.targets.find(t=>t.goal.rule===id)?.status).toBe('pass');
  const base=ruleSettings(p,id);
  const edge=configureRule(p,{...base,mode:'enter',trigger:'switch',scope:['enable'],
    when:{kind:'switch',id:'enable',on:true}},id).project;
  expect(branches(edge)).toEqual(['hit','miss','unchanged']);
  const power=configureRule(p,{...base,trigger:'power',scope:['vehicle']},id).project;
  expect(branches(power)).toEqual(['hit','miss']);
  const press=configureRule(p,{...base,mode:'enter',when:{kind:'switch',id:'enable',on:true}},id).project;
  expect(branches(press)).toEqual(['miss','unchanged']);
});

it('unions subjects and keeps unresolved branches for the wide condition table',()=>{
  const {id,project}=applyRulePreset(sample(),{code:'signal',title:'车门触发',trigger:'stop',target:'ordinary'});
  const rule=project.rules.logic[0]!;
  const branches=()=>validationTargets(project).filter(t=>t.goal.rule===id).map(t=>t.goal.branch);
  rule.trigger='opened';
  rule.scope=['D2'];
  rule.when={kind:'door',id:'D2',phase:'open'};
  expect(branches()).toEqual(['hit']);
  rule.scope.push('D1');
  expect(branches()).toEqual(['hit','miss']);
  rule.scope=['D2'];
  rule.trigger='sensor';
  rule.when={kind:'all',tests:[
    ...['D1','D2','D3'].map(id=>({kind:'door',id,phase:'open'} as const)),
    {kind:'switch',id:'enable',on:true},{kind:'sensor',id:'D2',on:true},
  ]};
  expect(branches()).toEqual(['hit','miss']);
});
