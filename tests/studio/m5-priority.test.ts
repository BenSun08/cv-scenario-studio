import { expect, it } from 'vitest';
import { priorityIssues, Simulation, type VehicleRule } from '@cv/core';
import { configureRule, diagnoseRules, previewOrder, removeRule, ruleCandidate, ruleSettings, type RuleSettings } from '@cv/project';
import { syncRecords } from '../../packages/project/src/order-records';
import { sample, verify } from './m5-orders';

const make=(id:string,priority:number,kind:'request'|'reject'):VehicleRule=>({
  id,priority,trigger:'switch',scope:['enable'],when:{kind:'switch',id:'enable',on:true},mode:'match',
  hit:[{kind,id:'ordinary'}],miss:[],
});
const lower=make('lower',1,'request'), opposed=make('opposed',1,'reject'), top=make('top',2,'request');
const alternate:VehicleRule={...opposed,when:{kind:'all',tests:[opposed.when,{kind:'power',on:true}]}};
function order(rules:VehicleRule[]) {
  const p=sample();
  p.rules.logic=structuredClone(rules);
  syncRecords(p);
  return verify(p);
}

it('keeps a compatible older order with overlapping low priorities playable',()=>{
  const p=order([lower,alternate,top]);
  const sim=new Simulation(previewOrder(p));
  sim.advance(0,[{kind:'switch',id:'enable',on:true}]);
  expect(sim.events.filter(e=>e.kind==='intent').map(e=>e.subject)).toEqual(['top']);
});

it('resolves all proposals for each subject and state before deciding a tie, independent of authoring order',()=>{
  for (const rules of [[lower,opposed,top],[top,opposed,lower],[opposed,top,lower]]) {
    const p=order(rules);
    for (const focus of [undefined,'lower','top','opposed']) {
      const issues=diagnoseRules(p,focus);
      expect(issues.filter(i=>i.blocking)).toEqual([]);
      expect(issues.some(i=>i.code==='PRIORITY')).toBe(true);
    }
    const sim=new Simulation(previewOrder(p));
    sim.advance(0,[{kind:'switch',id:'enable',on:true}]);
    expect(sim.events.filter(e=>e.kind==='intent').map(e=>e.subject)).toEqual(['top']);
  }
});

it('reports a real winning tie on any uncovered subject, condition, branch or repeated entry',()=>{
  for (const high of [
    {...top,when:{kind:'switch',id:'stroller',on:true} as const},
    {...top,mode:'enter' as const},
    {...top,hit:[{kind:'request' as const,id:'accessible'}]},
    {...top,scope:['stroller']},
  ]) {
    const p=order([lower,opposed,high]);
    for (const focus of [undefined,'lower','opposed']) {
      const found=diagnoseRules(p,focus).find(i=>i.code==='CONFLICT' && i.blocking);
      expect(found?.rules).toEqual(expect.arrayContaining(['lower','opposed']));
    }
    expect(()=>previewOrder(p)).toThrow(/互斥|conflict/);
  }
  const other=order([{...lower,scope:['enable','stroller']},{...opposed,scope:['enable','stroller']},top]);
  expect(diagnoseRules(other,'lower').some(i=>i.blocking)).toBe(true);
});

it('considers opposing actions on miss and a complementary pair of higher-priority rules',()=>{
  const upper={...top,when:{kind:'switch' as const,id:'stroller',on:true}};
  const second={...upper,id:'inverse',when:{kind:'not' as const,test:upper.when}};
  const p=order([lower,opposed,upper,second]);
  expect(diagnoseRules(p).filter(i=>i.blocking)).toEqual([]);
  expect(()=>previewOrder(p)).not.toThrow();
  const q=order([lower,opposed,{...upper,miss:upper.hit}]);
  expect(diagnoseRules(q).filter(i=>i.blocking)).toEqual([]);
  expect(()=>previewOrder(q)).not.toThrow();
});

it('retains the static guard for identical winning predicates outside the table budget',()=>{
  const when:VehicleRule['when']={kind:'all',tests:Array.from({length:10},(_,i)=>({kind:'switch',id:'s'+i,on:true}))};
  const pair=[{...lower,when},{...opposed,when}];
  expect(priorityIssues(pair,undefined,true)).toContainEqual({target:'ordinary',rules:['lower','opposed'],partial:false});
  expect(priorityIssues([...pair,{...top,when}]).some(i=>!i.partial)).toBe(false);
});

it('does not infer an unconditional door loop from a suppressed lower-priority transition',()=>{
  const first:VehicleRule={...lower,scope:['D1'],trigger:'opened',when:{kind:'power',on:true},hit:[{kind:'close',id:'D1'}]};
  const second:VehicleRule={...first,id:'open',trigger:'closed',hit:[{kind:'open',id:'D1'}]};
  const mask:VehicleRule={...first,id:'keep-open',priority:2,hit:second.hit};
  expect(diagnoseRules(order([first,second])).some(i=>i.code==='CYCLE')).toBe(true);
  const allowed=order([first,second,mask]);
  expect(diagnoseRules(allowed).filter(i=>i.blocking)).toEqual([]);
  expect(()=>previewOrder(allowed)).not.toThrow();
});

it('blocks editing or deleting a suppressing rule when the remaining winners now conflict',()=>{
  const p=order([lower,opposed,top]);
  const before=structuredClone(p);
  const base={...ruleSettings(p,'top'),noop:true};
  for (const change of [
    {mode:'enter'},{priority:0},{scope:['stroller']},{trigger:'press',scope:['stop']},
    {when:{kind:'switch',id:'stroller',on:true}},{hit:[{kind:'request',id:'accessible'}]},
  ]) {
    const edit={...base,...change} as RuleSettings;
    const found=ruleCandidate(p,edit,'top').issues.find(i=>i.blocking);
    expect(found?.rules).toEqual(expect.arrayContaining(['lower','opposed']));
    expect(()=>configureRule(p,edit,'top')).toThrow(/互斥/);
  }
  expect(()=>removeRule(p,'top')).toThrow(/互斥/);
  expect(p).toEqual(before);
  expect(()=>configureRule(p,{...base,title:'改名'},'top')).not.toThrow();
  expect(()=>removeRule(p,'opposed')).not.toThrow();
});

const shut:VehicleRule={...lower,trigger:'opened',scope:['D2'],when:{kind:'power',on:true},hit:[{kind:'close',id:'D2'}]};
const raise:VehicleRule={...shut,id:'raise',trigger:'closed',hit:[{kind:'open',id:'D2'}]};

it('keeps a terminating imported door policy playable when its opening permit also blocks closing',()=>{
  const p=order([shut,raise]);
  const door=p.rules.policies.find(policy=>policy.door==='D2')!;
  door.manual.requires=[{id:'stroller',on:true}];
  expect(door.holds).toContain('stroller');
  syncRecords(p);
  const sim=new Simulation(previewOrder(verify(p)));
  sim.advance(0,[{kind:'door',id:'D2',open:true}]);
  sim.advance(10,[{kind:'switch',id:'stroller',on:true},{kind:'door',id:'D2',open:true}]);
  sim.advance(10000,[]);
  expect(sim.events.filter(e=>e.kind==='rejected').map(e=>e.value)).toEqual(['stroller','held']);
  expect(sim.events.filter(e=>e.kind==='opened')).toHaveLength(1);
  expect(sim.events.some(e=>e.kind==='closed')).toBe(false);
});

it('marks a guarded door loop for replay and retains the blocking proof on an unguarded one',()=>{
  const p=order([shut,raise]);
  expect(diagnoseRules(p).some(i=>i.blocking && i.code==='CYCLE')).toBe(true);
  p.rules.policies.find(policy=>policy.door==='D2')!.manual.requires=[{id:'stroller',on:true}];
  const issues=diagnoseRules(p);
  expect(issues.filter(i=>i.blocking)).toEqual([]);
  expect(issues.some(i=>i.code==='DYNAMIC')).toBe(true);
});

it('checks a newly unmasked loop on edits and removals without blocking unrelated repairs',()=>{
  const keep={...shut,id:'keep',hit:raise.hit,priority:3};
  const p=order([shut,raise,keep]);
  expect(()=>configureRule(p,{...ruleSettings(p,'keep'),noop:true,priority:0},'keep')).toThrow(/循环/);
  expect(()=>removeRule(p,'keep')).toThrow(/循环/);
  const imported=order([shut,raise,top]);
  expect(()=>configureRule(imported,{...ruleSettings(imported,'top'),noop:true,title:'修订'},'top')).not.toThrow();
});

function afterArrival(trigger:'opened'|'closed'|'opening'|'closing',phase:'closed'|'open'|'opening'|'closing') {
  const a:VehicleRule={...lower,trigger,scope:['D1'],when:{kind:'door',id:'D1',phase}};
  const b:VehicleRule={...a,id:'other',when:{kind:'not',test:{kind:'door',id:'D1',phase:phase==='closed'?'open':'closed'}},hit:opposed.hit};
  return [a,b] as const;
}

it('plays an older order whose opposing proposals never coincide on the actual door event',()=>{
  const [a,b]=afterArrival('opened','closed');
  const p=order([a,b]);
  const sim=new Simulation(previewOrder(p));
  sim.advance(0,[{kind:'door',id:'D1',open:true}]);
  sim.advance(8000);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','miss']);
  expect(sim.events.some(e=>e.kind==='intent')).toBe(false);
});

it('uses each event subject and phase, including miss proposals and scopes shared with another door',()=>{
  for (const [trigger,phase] of [['opened','open'],['closed','closed'],['opening','opening'],['closing','closing']] as const) {
    const opposite=phase==='closed'?'open':'closed';
    const [a,b]=afterArrival(trigger,opposite);
    expect(diagnoseRules(order([a,b])).some(i=>i.blocking)).toBe(false);
    expect(priorityIssues([a,{...b,when:a.when}]).some(i=>!i.partial)).toBe(false);
    const [live,against]=afterArrival(trigger,phase);
    expect(diagnoseRules(order([live,against])).some(i=>i.blocking&&i.code==='CONFLICT')).toBe(true);
    expect(diagnoseRules(order([live,{...b,when:{kind:'not',test:live.when},hit:live.hit,miss:opposed.hit}])).some(i=>i.blocking)).toBe(true);
    const scope=['D1','D2'];
    expect(diagnoseRules(order([{...a,scope},{...b,scope}])).some(i=>i.blocking)).toBe(true);
  }
});

it('only allows an enter proposal when the same input could have changed the condition',()=>{
  const entered:VehicleRule={...opposed,mode:'enter'};
  for (const rule of [
    {...entered,trigger:'press' as const,scope:['stop']},
    {...entered,scope:['stroller']},
    {...entered,trigger:'sensor' as const,scope:['D2']},
    {...entered,trigger:'closed' as const,scope:['D2']},
  ]) {
    const match:VehicleRule={...rule,mode:'match',id:'match',when:{kind:'power',on:true},hit:lower.hit};
    const p=order([rule,match]);
    expect(diagnoseRules(p).some(i=>i.blocking)).toBe(false);
  }
  const current:VehicleRule={...lower,when:{kind:'power',on:true}};
  expect(diagnoseRules(order([current,entered])).some(i=>i.blocking)).toBe(true);
});

it('checks proposals after the configured request clear event instead of before it',()=>{
  const a:VehicleRule={...lower,trigger:'opening',scope:['D1'],when:{kind:'request',id:'ordinary',on:true}};
  const b:VehicleRule={...a,id:'other',when:{kind:'power',on:true},hit:opposed.hit};
  const p=order([a,b]);
  const sim=new Simulation(previewOrder(p));
  sim.advance(0,[{kind:'press',id:'stop'}]);
  sim.advance(100,[{kind:'door',id:'D1',open:true}]);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','hit']);
  const peer={...b,hit:a.hit};
  expect(diagnoseRules(order([a,peer])).some(i=>i.code==='OVERLAP')).toBe(false);
  const q=order([a,b]);
  q.rules.groups.find(g=>g.id==='ordinary')!.at='opened';
  expect(diagnoseRules(q).some(i=>i.code==='CONFLICT' && i.blocking)).toBe(true);
});

it('requires an event witness for a winning tie beyond the enumeration limit',()=>{
  const tests=Array.from({length:10},(_,i)=>({kind:'switch' as const,id:'s'+i,on:i%3!==0}));
  const when:VehicleRule['when']={kind:'all',tests};
  const pressed:VehicleRule={...lower,trigger:'press',scope:['stop'],mode:'enter',when};
  const flipped:VehicleRule={...pressed,id:'flipped',hit:opposed.hit};
  for (const staticOnly of [false,true]) {
    const result=(a:VehicleRule,b:VehicleRule)=>priorityIssues([a,b],undefined,staticOnly);
    expect(result(pressed,flipped)).toEqual([expect.objectContaining({partial:true})]);
    expect(result({...pressed,mode:'match'},flipped)).toEqual([expect.objectContaining({partial:true})]);
    const impossible:VehicleRule['when']={kind:'all',tests:[...tests,{kind:'door',id:'D1',phase:'closed'}]};
    const asDoor=(r:VehicleRule):VehicleRule=>({...r,trigger:'opened',mode:'match',scope:['D1'],when:impossible});
    expect(result(asDoor(pressed),asDoor(flipped))).toEqual([expect.objectContaining({partial:true})]);
    const live=(r:VehicleRule):VehicleRule=>({...r,trigger:'switch',scope:['s8']});
    expect(result(live(pressed),live(flipped))).toEqual([expect.objectContaining({partial:false})]);
    const stable=(r:VehicleRule):VehicleRule=>({...r,trigger:'switch',scope:['unrelated']});
    expect(result(stable(pressed),stable(flipped))).toEqual([expect.objectContaining({partial:true})]);
  }
});

it('previews and runs a wide press pair that can only skip its matching branches',()=>{
  const tests:VehicleRule['when'][]=['D1','D2','D3'].map(id=>({kind:'door',id,phase:'closed'}));
  tests.push({kind:'switch',id:'enable',on:false},{kind:'switch',id:'stroller',on:false});
  const a:VehicleRule={...lower,trigger:'press',scope:['stop'],mode:'enter',when:{kind:'all',tests}};
  const b:VehicleRule={...a,id:'other',hit:opposed.hit};
  const p=order([a,b]);
  const issues=diagnoseRules(p);
  expect(issues.some(i=>i.blocking)).toBe(false);
  expect(issues.some(i=>i.code==='PARTIAL')).toBe(true);
  const sim=new Simulation(previewOrder(p));
  sim.advance(0,[{kind:'press',id:'stop'}]);
  expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['unchanged','unchanged']);
  expect(sim.requests.map(r=>r.group)).toEqual(['ordinary']);
  const live=order([{...a,mode:'match'},{...b,mode:'match'}]);
  expect(()=>previewOrder(live)).toThrow(/互斥|conflict/);
});

const powerEntry:VehicleRule={...lower,mode:'enter',trigger:'power',scope:['vehicle']};
const whileOn:VehicleRule={...opposed,trigger:'power',scope:['vehicle'],when:{kind:'power',on:true}};

it('preserves the original power transition across switch and sensor histories',()=>{
  for (const when of [powerEntry.when,{kind:'sensor' as const,id:'D2',on:true}]) {
    const p=order([{...powerEntry,when},whileOn]);
    const sim=new Simulation(previewOrder(p));
    sim.advance(0,[{kind:'power',on:false}]);
    sim.advance(10,[{kind:'switch',id:'enable',on:true},{kind:'sensor',id:'D2',on:true}]);
    sim.advance(20,[{kind:'power',on:true}]);
    expect(sim.events.filter(e=>e.kind==='rule').map(e=>e.value)).toEqual(['miss','miss','unchanged','hit']);
    expect(sim.events.filter(e=>e.kind==='intent').map(e=>e.subject)).toEqual(['opposed']);
  }
});

function reversal(request:boolean) {
  const link=(id:string,trigger:'opened'|'closed',from:string,kind:'open'|'close'|'request',target:string):VehicleRule=>({
    ...shut,id,trigger,scope:[from],hit:[{kind,id:target}],
  });
  const rules=[
    link('follow','opened','D1','open','D2'),
    link('shut-one','opened','D2','close','D1'),
    link('shut-two','closed','D1','close','D2'),
    link('restart','closed','D2','open','D1'),
  ];
  if (request) rules.push(link('reverse','closed','D1','request','open-out2'));
  const p=order(rules);
  for (const d of p.rules.policies) {
    d.outside.requires=[];
    d.manual.close=d.inside.close=d.outside.close=null;
  }
  syncRecords(p);
  return verify(p);
}

it('preserves a terminating cross-door chain interrupted by a simultaneous passenger request',()=>{
  const sim=new Simulation(previewOrder(reversal(true)));
  sim.advance(0,[{kind:'door',id:'D1',open:true}]);
  sim.advance(60000);
  expect(sim.events.filter(e=>e.kind==='closed').map(e=>e.subject)).toEqual(['D1']);
  expect(sim.events.filter(e=>e.kind==='opened').map(e=>e.subject)).toEqual(['D1','D2','D2']);
  const count=sim.events.length;
  sim.advance(120000);
  expect(sim.events).toHaveLength(count);
});

it('keeps genuine power conflicts and unconditional chains blocking',()=>{
  const off:VehicleRule={...whileOn,when:{kind:'power',on:false}};
  const falling:VehicleRule={...powerEntry,when:{kind:'switch',id:'enable',on:false}};
  const switched=order([falling,off]);
  expect(diagnoseRules(switched).some(i=>i.blocking && i.code==='CONFLICT')).toBe(true);
  expect(diagnoseRules(order([falling,whileOn])).some(i=>i.blocking)).toBe(false);
  expect(diagnoseRules(order([{...powerEntry,when:whileOn.when},whileOn])).some(i=>i.blocking)).toBe(true);
  const safe=diagnoseRules(reversal(true));
  expect(safe.some(i=>i.blocking)).toBe(false);
  expect(safe.some(i=>i.code==='DYNAMIC')).toBe(true);
  expect(diagnoseRules(reversal(false)).some(i=>i.blocking && i.code==='CYCLE')).toBe(true);
});

it('distinguishes retained and released switches, powered lamps and interrupted door motion',()=>{
  const off={...whileOn,when:{kind:'power' as const,on:false}};
  const falling={...powerEntry,when:{kind:'switch' as const,id:'enable',on:false}};
  const p=order([falling,off]);
  p.rules.retention=[{id:'keep-enable',value:{kind:'switch',id:'enable',clock:'freeze',resume:'restore'}}];
  syncRecords(p);
  const sim=new Simulation(previewOrder(verify(p)));
  sim.advance(0,[{kind:'switch',id:'enable',on:true},{kind:'power',on:false},{kind:'power',on:true}]);
  expect(sim.events.filter(e=>e.kind==='intent').map(e=>e.subject)).toEqual(['opposed']);
  for (const when of [
    {kind:'light',id:'driver',on:true},
    {kind:'door',id:'D2',phase:'opening'},
    {kind:'request',id:'ordinary',on:true},
  ] as const) {
    const a=order([{...powerEntry,mode:'match',when},off]);
    expect(diagnoseRules(a).some(i=>i.blocking)).toBe(false);
  }
  const atRest=order([{...powerEntry,when:{kind:'door',id:'D2',phase:'stopped'}},off]);
  expect(diagnoseRules(atRest).some(i=>i.blocking)).toBe(true);
});

it('does not treat a closing as certain if another opening is triggered before arrival',()=>{
  const p=reversal(false);
  p.rules.logic.push({...shut,id:'reverse-at-motion',trigger:'closing',hit:[{kind:'request',id:'open-out2'}]});
  syncRecords(p);
  const sim=new Simulation(previewOrder(verify(p)));
  sim.advance(0,[{kind:'door',id:'D1',open:true}]);
  sim.advance(60000);
  expect(sim.events.filter(e=>e.kind==='closed').map(e=>e.subject)).toEqual(['D1']);
});
