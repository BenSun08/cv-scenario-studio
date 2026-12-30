import { expect, it } from 'vitest';
import { priorityIssues, Simulation, type VehicleRule } from '@cv/core';
import { diagnoseRules, previewOrder } from '@cv/project';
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
