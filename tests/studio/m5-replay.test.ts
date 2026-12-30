import { expect, it } from 'vitest';
import { Simulation, type Operation } from '@cv/core';
import {
  addRequest, applyDelays, applyRulePreset, configureRequest, configureRule, lampDefaults,
  previewOrder, referenceOrder, replayPath, requestSettings, ruleSettings, type TrialStep,
} from '@cv/project';
import { orbit, sample, verify } from './m5-orders';

const press = (id:string) => ({kind:'press',id} as const);
const command = (at:number,action:Operation):TrialStep=>({at,action});
const enable = (on:boolean) => ({kind:'switch',id:'enable',on} as const);

it('W3 attributes actual rule inputs, precedence and shared demand events without changing any player fact',()=>{
  const group = addRequest(sample(),{zh:'新辅助请求',en:'New assistance'});
  const added = configureRequest(group.project,group.id,{...requestSettings(group.project,group.id),
    lights:[{...lampDefaults('chair'),ms:3000}],clear:['D1']});
  const link = applyRulePreset(added,{code:'assist',title:'辅助联动',trigger:'enable',target:group.id});
  const fields = ruleSettings(link.project,link.id);
  const veto = configureRule(link.project,{...fields,priority:70,title:'禁止',
    when:{kind:'switch',id:'stroller',on:true},hit:[{kind:'reject',id:group.id}],miss:[],noop:true});
  const p = verify(veto.project);
  const steps = [command(0,enable(true)),command(180,enable(false)),command(200,{kind:'switch',id:'stroller',on:true}),
    command(300,enable(true)),{at:3500}];
  const {current} = replayPath(p,p.order.initial,steps);
  const observed = current.visits.filter(v=>v.rule===link.id);
  expect(observed.map(v=>[v.branch,v.reads[0]?.matched])).toEqual([['hit',true],['miss',false],['hit',true]]);
  expect(observed[2]!.blocked).toEqual([{target:group.id,winner:veto.id,priority:70}]);
  expect(current.sim.events.filter(e=>e.kind==='on' || e.kind==='off').map(e=>[e.at,e.subject])).toEqual([[0,'chair'],[180,'chair']]);
  const player = new Simulation(previewOrder(p));
  player.advance(0,[enable(true)]);player.advance(180,[enable(false)]);
  player.advance(200,[{kind:'switch',id:'stroller',on:true}]);player.advance(300,[enable(true)]);player.advance(3500);
  expect(current.sim.trace()).toEqual(player.trace());
});

it('L3 compares mapped orders from the same input state, keeps independent policies and refuses absent, stale or ambiguous mappings',async()=>{
  const ref = await orbit();
  const p = verify(referenceOrder(ref,'REPLAY-ORBIT'));
  const to = (from:string)=>p.studio.mapping!.find(m=>m.from===from)!.to;
  const policy = p.rules.policies[1]!;
  const initial = {power:true,open:[],obstructed:[],on:[to('release-key')]};
  const steps = [command(0,press(to('centre-pad'))),{at:8000}];
  const first = replayPath(p,initial,steps,ref);
  expect(first.comparison?.different).toBe(false);
  const changed = verify(applyDelays(p,[{door:policy.door,policy:policy.id,source:'outside',value:3000}]));
  const second = replayPath(changed,initial,steps,ref);
  expect(second.comparison?.different).toBe(true);
  expect(second.comparison?.reference.sim.events.find(e=>e.kind==='timer')?.value).toBe(4100);
  expect(second.current.sim.events.find(e=>e.kind==='timer')?.value).toBe(3000);
  expect(second.comparison?.differences.some(d=>d.left?.kind==='closing' && d.right?.at!==d.left.at)).toBe(true);
  expect(first.current.sim.events.find(e=>e.kind==='timer')?.value).toBe(4100);
  expect(replayPath(changed,initial,steps,sample()).unavailable).toMatch(/参考/);
  const unrelated = structuredClone(changed);
  unrelated.studio.mapping = unrelated.studio.mapping!.filter(m=>m.from!=='centre-pad');
  expect(replayPath(unrelated,initial,steps,ref).unavailable).toMatch(/映射/);
  expect(replayPath(changed,initial,steps).comparison).toBeUndefined();
  expect(changed.verification).toEqual(p.verification);
});

it('simultaneous inputs settle before auto-close and rejection reasons retain the actual missing permission',()=>{
  const p = sample();
  const initial = {power:true,on:[],open:[],obstructed:[]};
  const trace = [command(0,press('out2')),command(500,enable(true)),command(500,press('out2')),
    command(6900,{kind:'sensor',id:'D2',on:true}),{at:7000}];
  const {sim}=replayPath(p,initial,trace).current;
  expect(sim.events.find(e=>e.kind==='rejected')?.value).toBe('enable');
  expect(sim.events.filter(e=>e.kind==='closing')).toEqual([]);
  expect(sim.door('D2').phase).toBe('open');
  expect(sim.holds('D2')).toEqual(['sensor']);
  expect(sim.events.find(e=>e.kind==='cancel')?.at).toBe(6900);
  for (const invalid of [[{at:-1}],[{at:1},{at:0}],[{at:0.5}],[command(0,press('missing'))]])
    expect(()=>replayPath(p,initial,invalid)).toThrow();
});

it('replaying a changed condition from the frozen initial state drops obsolete outputs and keeps the earlier trace intact',()=>{
  const linked = applyRulePreset(sample(),{code:'assist',title:'辅助联动',trigger:'enable',target:'accessible'});
  const p = verify(linked.project);
  const initial = structuredClone(p.order.initial);
  const steps = [command(0,enable(true))];
  const a = replayPath(p,initial,steps);
  const q = configureRule(p,{...ruleSettings(p,linked.id),when:{kind:'switch',id:'stroller',on:true}},linked.id).project;
  expect(()=>replayPath(q,initial,steps)).toThrow(/待核实/);
  const b = replayPath(verify(q),initial,steps);
  expect(a.current.sim.channels).toContain('chair');
  expect(b.current.sim.channels).not.toContain('chair');
  expect(b.current.visits[0]?.branch).toBe('miss');
  expect(b.current.visits[0]?.reads[0]?.test).toEqual({kind:'switch',id:'stroller',on:true});
});
