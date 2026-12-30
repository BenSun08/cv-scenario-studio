import { expect, it } from 'vitest';
import { byId, Simulation, type VehicleRule } from '@cv/core';
import {
  applyRulePreset, configureRule, configureRequest, decisionTable, describeBranches, diagnoseRules, inspectBatch,
  previewOrder, referenceOrder, requestSettings, ruleSettings, setInstallation, type RuleSettings, type StudioProject,
} from '@cv/project';
import { syncRecords } from '../../packages/project/src/order-records';
import { reopen, sample, verify } from './m5-orders';

const input = {code:'assist',trigger:'enable',target:'accessible',title:'开关联动'} as const;
const basic = ():RuleSettings => ({
  title:'双条件',trigger:'switch',scope:['enable'],priority:7,mode:'match',noop:false,
  when:{kind:'all',tests:[{kind:'switch',id:'enable',on:true},{kind:'not',test:{kind:'sensor',id:'D2',on:true}}]},
  hit:[{kind:'request',id:'ordinary'}],miss:[{kind:'release',id:'ordinary'}],
});
const run = (p:StudioProject) => new Simulation(previewOrder(verify(p)));
const command = (on:boolean) => ({kind:'switch',id:'enable',on} as const);

it('T2 copies two independent pins including dependencies, parameters, objects and source on reference and exchange',async()=>{
  const p = sample(),snapshot = structuredClone(input);
  const first = applyRulePreset(p,input), second = applyRulePreset(first.project,{...input,title:'开关联动二'});
  const original = structuredClone(second.project);
  const key = first.id;
  const fields = ruleSettings(second.project,key);
  fields.priority = 31;
  fields.hit[0]!.id='with-pram';
  const q = await reopen(configureRule(second.project,fields,key).project);
  expect(first.id).not.toBe(second.id);
  const pin = q.studio.ruleInfo!.find(x=>x.owner===key)!;
  expect(pin.revision).toBe(2);
  expect(pin.preset?.values.hit[0]?.id).toBe('accessible');
  expect(pin.preset?.values.scope).toEqual(['enable']);
  expect(pin.preset?.version).toBe('1');
  expect(ruleSettings(q,second.id)).toEqual(ruleSettings(original,second.id));
  expect(ruleSettings(q,key).hit[0]?.id).toBe('with-pram');
  expect(q.sources.records.find(x=>x.owner===key && !x.field)).toMatchObject({origin:'template',version:'1',state:'pending'});
  const r = await reopen(referenceOrder(q,'NEXT-RULE'));
  const mapped = (id:string)=>r.studio.mapping!.find(m=>m.from===id)!.to;
  const inherited = r.studio.ruleInfo!.find(i=>i.owner===mapped(key))!.preset!.values;
  expect(inherited.scope).toEqual([mapped('enable')]);
  expect(inherited.hit[0]!.id).toBe(mapped('accessible'));
  expect(previewOrder(verify(r)).rules).toHaveLength(2);
  expect(JSON.stringify(previewOrder(verify(r)))).not.toContain('开关联动二');
  expect(applyRulePreset(sample(),input).project.rules.logic[0]?.hit[0]?.id).toBe('accessible');
  expect(second.project).toEqual(original);
  expect(input).toEqual(snapshot);
  expect(()=>applyRulePreset(p,{...input,trigger:'absent'})).toThrow();
  expect(()=>applyRulePreset(p,{...input,code:'foreign'} as never)).toThrow();
});

it('L1 saves a nested condition, lifecycle and branch order. Enter and match differ on identical input',async()=>{
  for (const mode of ['match','enter'] as const) {
    const fields = basic();
    fields.when = {kind:'any',tests:[fields.when,{kind:'door',id:'D3',phase:'open'}]};
    fields.mode = mode;
    fields.hit.push({kind:'open',id:'D1'});
    const {project,id} = configureRule(sample(),fields);
    expect(inspectBatch(project).some(r=>r.owner===id)).toBe(true);
    const q = await reopen(project);
    expect(ruleSettings(q,id)).toEqual(fields);
    expect(configureRule(q,ruleSettings(q,id),id).project).toBe(q);
    const sim = run(q);
    sim.advance(0,[command(true)]); sim.advance(100,[command(true)]);sim.advance(200,[command(false)]);
    expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['hit',mode==='enter'?'unchanged':'hit','miss']);
    expect(sim.events.filter(e=>e.kind==='opening').map(e=>e.subject)).toEqual(['D1']);
    expect(sim.requests).toHaveLength(0);
    expect(describeBranches(q).some(b=>b.key===id+':unchanged')).toBe(mode==='enter');
  }
});

it('L1 rejects unknown capabilities, script, direct phase writes, untyped targets, invalid scope, bad priorities and missing conditions',()=>{
  const p = sample(), before = structuredClone(p);
  for (const bad of [
    {hit:[{kind:'writeDoor',id:'D1'}]},{hit:[{kind:'open',id:'D1',phase:'closed'}]},
    {hit:[{kind:'request',id:'driver'}]},{hit:[]},{scope:[]},{scope:['enable','enable']},{priority:1000},
    {trigger:'script'},{when:{kind:'expr',code:'1'}},{when:{kind:'any',tests:[]}},{script:'hello'},
    {trigger:'press',scope:['enable']},{trigger:'sensor',scope:['D1']},{when:{kind:'light',id:'enable',on:true}},
  ]) expect(()=>configureRule(p,{...basic(),...bad} as RuleSettings)).toThrow();
  expect(()=>configureRule(setInstallation(p,'enable','unknown'),basic())).toThrow(/实装/);
  expect(p).toEqual(before);
});

it('L2 derives reachable rows, conflicts, parallel actions, priority and exact uncovered ranges using stable branch identities',async()=>{
  const first = configureRule(sample(),basic());
  const q = first.project;
  const rule = byId(q.rules.logic,first.id);
  expect(decisionTable(rule).rows.filter(r=>r.branch==='hit')).toHaveLength(1);
  expect(decisionTable(rule).rows.filter(r=>r.branch==='miss')).toHaveLength(3);
  const second:VehicleRule={...structuredClone(rule),id:'other',when:{kind:'switch',id:'enable',on:true},
    hit:[{kind:'reject',id:'ordinary'}],miss:[]};
  const inspect = (other:VehicleRule) => diagnoseRules({...q,rules:{...q.rules,logic:[rule,other]}});
  expect(inspect(second).map(d=>d.code)).toEqual(expect.arrayContaining(['MISSING_BRANCH','CONFLICT']));
  expect(()=>configureRule(q,{...basic(),title:'冲突',hit:second.hit,when:second.when})).toThrow(/互斥/);
  expect(inspect({...second,priority:8}).some(d=>d.code==='PRIORITY')).toBe(true);
  expect(inspect({...second,hit:rule.hit}).some(d=>d.code==='OVERLAP')).toBe(true);
  expect(inspect({...second,hit:[{kind:'open',id:'D2'}]}).some(d=>d.code==='PARALLEL')).toBe(true);
  const revised = configureRule(q,{...basic(),title:'修订',miss:[],noop:true},rule.id).project;
  expect(diagnoseRules(revised).map(d=>d.code)).not.toContain('MISSING_BRANCH');
  const before = describeBranches(revised).map(b=>b.key);
  const copy = await reopen(revised);
  expect(describeBranches(copy).map(b=>b.key)).toEqual(before);
  expect(new Set(before).size).toBe(before.length);
  const wide:VehicleRule = {...rule,when:{kind:'any',tests:Array.from({length:12},(_,i)=>({kind:'switch',id:'s'+i,on:true}))}};
  const table = decisionTable(wide);
  expect(table.total).toBe(4096);
  expect(table.rows.length).toBeLessThan(table.total);
  expect(table.unchecked).toBe(4096-table.rows.length);
  expect(inspect(wide).some(d=>d.code==='PARTIAL')).toBe(true);
});

it('L2 rejects contradictions through negation and request exclusivity, detects fast and timed cycles, retains valid opposite branches',()=>{
  const p = sample();
  const a = basic();
  for (const x of [
    {kind:'all',tests:[a.when,{kind:'not',test:a.when}]},
    {kind:'all',tests:[{kind:'request',id:'ordinary',on:true},{kind:'waiting',id:'ordinary',on:true}]},
    {kind:'all',tests:[{kind:'door',id:'D1',phase:'open'},{kind:'door',id:'D1',phase:'closed'}]},
  ]) expect(()=>configureRule(p,{...a,when:x} as RuleSettings)).toThrow(/矛盾/);
  for (const [up,down] of [['opening','closing'],['opened','closed']] as const) {
    const rule:RuleSettings = {...a,trigger:up,scope:['D1'],when:{kind:'power',on:true},
      hit:[{kind:'close',id:'D1'}],miss:[],noop:true};
    const first = configureRule(p,rule);
    expect(()=>configureRule(first.project,{...rule,title:'循环',trigger:down,hit:[{kind:'open',id:'D1'}]})).toThrow(/循环/);
  }
  const positive = configureRule(p,{...a,miss:[],noop:true});
  const inverse = configureRule(positive.project,{...a,title:'互斥分支',when:{kind:'not',test:a.when},
    hit:[{kind:'reject',id:'ordinary'}],miss:[],noop:true});
  expect(diagnoseRules(inverse.project).filter(d=>d.blocking)).toEqual([]);
});

it('L2 identifies where rule intent meets current request timing and permission memory',()=>{
  const p=sample();
  const v=requestSettings(p,'open-out3');
  const q=configureRequest(p,'open-out3',{...v,repeat:{ring:true,retime:false,refresh:true}});
  const {project,id}=configureRule(q,{...basic(),hit:[{kind:'request',id:'open-out3'}]});
  const row=describeBranches(project).find(b=>b.key===id+':hit')!;
  expect(row.requests).toEqual([expect.objectContaining({group:'open-out3',memory:8000,repeat:{ring:true,retime:false,refresh:true}})]);
});

it('blocks imported loops and missing preset dependencies at the project boundary, only the explicit permission switch can authorize',async()=>{
  const p=sample();
  const seed = {code:'permission',title:'车外使能',trigger:'out2',target:'open-out2',permission:'enable'} as const;
  const result = applyRulePreset(p,seed);
  const sim=run(result.project);
  sim.advance(0,[{kind:'press',id:'out2'}]);
  sim.advance(500,[command(true),{kind:'press',id:'out2'}]);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit']);
  expect(()=>applyRulePreset(p,{...seed,target:'ordinary'})).toThrow(/绑定/);
  result.project.manifest.required = result.project.manifest.required.filter(k=>k!=='rule-authoring-v1');
  await expect(reopen(result.project)).rejects.toThrow();
  const follow:VehicleRule = {id:'immediate',scope:['D1'],trigger:'opening',when:{kind:'power',on:true},
    priority:0,hit:[{kind:'close',id:'D1'}],miss:[],mode:'match'};
  p.rules.logic=[follow,{...follow,id:'again',trigger:'closing',hit:[{kind:'open',id:'D1'}]}];
  syncRecords(p);
  const imported=verify(await reopen(p));
  expect(()=>previewOrder(imported)).toThrow(/循环/);
});

it('L2 still checks the edited rule after a crowded trigger exceeds the optional pair budget',()=>{
  const q=sample();
  const first = configureRule(q,{...basic(),hit:[{kind:'request',id:'ordinary'}],miss:[],noop:true});
  const batch = first.project, seed=batch.rules.logic[0]!;
  batch.rules.logic.push(...Array.from({length:165},(_,i)=>({...seed,id:'other-'+i})));
  syncRecords(batch);
  expect(()=>configureRule(batch,{...basic(),hit:[{kind:'reject',id:'ordinary'}],miss:[],noop:true})).toThrow(/互斥/);
});

it('detects an alternating four-edge loop but does not block an idempotent cascade across doors',()=>{
  const p=sample();
  const link=(trigger:'opened'|'closed',from:string,kind:'open'|'close',id:string):RuleSettings=>({
    ...basic(),trigger,scope:[from],when:{kind:'power',on:true},hit:[{kind,id}],miss:[],noop:true,
  });
  const a=configureRule(p,link('opened','D1','open','D2')).project;
  const b=configureRule(a,link('opened','D2','close','D1')).project;
  const c=configureRule(b,link('closed','D1','close','D2')).project;
  expect(()=>configureRule(c,link('closed','D2','open','D1'))).toThrow(/循环/);
  expect(()=>configureRule(a,link('opened','D2','open','D1'))).not.toThrow();
});
