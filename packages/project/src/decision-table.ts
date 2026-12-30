import { sampleConditions, type VehicleRule } from '@cv/core';
import type { StudioProject } from './engineering';

export type Branch = 'hit' | 'miss' | 'unchanged';
export type { Dimension } from '@cv/core';

export function decisionTable(rule:VehicleRule) {
  const table = sampleConditions([rule.when],rule.trigger);
  return {...table,rows:table.rows.map(({values,results})=>({
    values,branch:(results[0]?'hit':'miss') as Branch,
    canSkip:rule.mode==='enter' && results[0]===true,
  }))};
}

// A witness is a possible current state, not evidence that it was reached.
// An unsearched range cannot prove that two branches are disjoint.
export function branchPairs(a:VehicleRule,b:VehicleRule) {
  const table = sampleConditions([a.when,b.when],a.trigger);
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
