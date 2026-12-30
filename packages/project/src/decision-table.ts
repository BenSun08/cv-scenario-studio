import { sampleConditions, sampleEvent, type EventPolicies, type VehicleRule } from '@cv/core';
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
export function branchPairs(a:VehicleRule,b:VehicleRule,policies:EventPolicies) {
  const pairs = new Set<string>();
  let remaining=128;
  let partial=false;
  const shared=new Set(b.scope);
  for (const id of a.scope) if (shared.has(id)) {
    if (!remaining) {partial=true;break;}
    const table=sampleEvent([a,b],id,policies);
    if (table.unchecked || table.rows.length>remaining) partial=true;
    for (const {branches,dynamic} of table.rows.slice(0,remaining)) {
      if (dynamic) partial=true;
      else if (!branches.includes('unchanged')) pairs.add(branches.join('/'));
    }
    remaining=Math.max(0,remaining-table.rows.length);
    if (pairs.size===4) return {pairs,partial:false};
  }
  return {pairs,partial};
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
