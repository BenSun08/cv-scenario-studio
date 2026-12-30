import { conditionHolds, type Condition, type StateTest, type VehicleRule } from '@cv/core';
import { visitTests } from './rule-contract';
import type { StudioProject } from './engineering';

export type Branch = 'hit' | 'miss' | 'unchanged';
const rowLimit = 128;
type Value = boolean | string;
export type Dimension = {kind:StateTest['kind'];id:string;values:Value[]};
const field = (t:StateTest) => t.kind==='power' ? 'power' : (t.kind==='waiting'?'request':t.kind)+'/'+t.id;

function dimensions(conditions:Condition[],trigger:VehicleRule['trigger']) {
  const axes = new Map<string,Dimension>();
  for (const when of conditions) visitTests(when,t=>{
    const key = field(t);
    if (axes.has(key)) return;
    const values = t.kind==='door' ? ['closed','opening','open','closing','stopped'] :
      t.kind==='request' || t.kind==='waiting' ? ['inactive','request','waiting'] :
      t.kind==='power' && trigger!=='power' ? [true] : [false,true];
    axes.set(key,{kind:t.kind==='waiting'?'request':t.kind,id:'id' in t?t.id:'vehicle',values});
  });
  return axes;
}

function samples(conditions:Condition[],trigger:VehicleRule['trigger']) {
  const dims = dimensions(conditions,trigger);
  const totals = [...dims.values()].reduce((n,axis)=>n*axis.values.length,1);
  const total = Number.isSafeInteger(totals)?totals:Infinity;
  const count = Math.min(total,rowLimit);
  const rows = Array.from({length:count},(_,index)=>{
    const values = new Map<string,Value>();
    for (const [key,axis] of dims) {
      values.set(key,axis.values[index%axis.values.length]!);
      index = Math.floor(index/axis.values.length);
    }
    const results = conditions.map(c=>conditionHolds(c,t=>{
      const value = values.get(field(t));
      if (t.kind==='door') return t.phase===value;
      if (t.kind==='request' || t.kind==='waiting') return (t.kind===value)===t.on;
      return value===t.on;
    }));
    return {values:[...values.values()],results};
  });
  return {dimensions:[...dims.values()],total,unchecked:total-count,rows};
}

export function decisionTable(rule:VehicleRule) {
  const table = samples([rule.when],rule.trigger);
  return {...table,rows:table.rows.map(({values,results})=>({
    values,branch:(results[0]?'hit':'miss') as Branch,
    canSkip:rule.mode==='enter' && results[0]===true,
  }))};
}

// A witness is a possible current state, not evidence that it was reached.
// An unsearched range cannot prove that two branches are disjoint.
export function branchPairs(a:VehicleRule,b:VehicleRule) {
  const table = samples([a.when,b.when],a.trigger);
  const pairs = new Set(table.rows.map(r=>(r.results[0]?'hit':'miss')+'/'+(r.results[1]?'hit':'miss')));
  return {pairs,partial:!!table.unchecked};
}

export function describeBranches(p:StudioProject) {
  const groups = new Map(p.rules.groups.map(g=>[g.id,g]));
  const policies = new Map(p.rules.policies.map(r=>[r.door,r]));
  return p.rules.logic.flatMap(r=>{
    const keys:Branch[] = r.mode==='enter'?['hit','miss','unchanged']:['hit','miss'];
    return keys.map(branch=>{
      const actions = branch==='unchanged'?[]:r[branch];
      const requests = actions.flatMap(a=>{
        const g = a.kind==='request'?groups.get(a.id):undefined;
        if (!g) return [];
        const op = g.operate;
        const policy = op && policies.get(op.door)?.[op.source];
        return [{group:g.id,repeat:g.repeat,memory:policy?.memory ?? null,closeMs:policy?.close?.ms ?? null,
          clear:g.clear,at:g.at,operate:op}];
      });
      return {key:r.id+':'+branch,rule:r.id,branch,actions,requests};
    });
  });
}
