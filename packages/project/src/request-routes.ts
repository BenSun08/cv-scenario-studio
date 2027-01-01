import { eventPolicies, resolveIntents, sampleEvent, type EventPolicies, type Intent, type VehicleRule } from '@cv/core';
import { decisionTable, type Branch } from './decision-table';
import type { StudioProject } from './engineering';

const sampleBudget=128;

// Union every trigger subject. A partial table cannot rule out an unseen
// state. Fall back to the broader condition table in that case.
function possibleBranches(rule:VehicleRule,policies:EventPolicies) {
  const available=new Set<Branch>();
  let remaining=sampleBudget;
  for(const id of rule.scope) {
    const table=remaining>0?sampleEvent([rule],id,policies):undefined;
    if(!table || table.unchecked || table.rows.some(r=>r.dynamic)) {
      const base=decisionTable(rule);
      if(base.unchecked || base.rows.some(r=>r.branch==='miss')) available.add('miss');
      if(base.unchecked || base.rows.some(r=>r.branch==='hit')) {
        if(rule.mode==='enter') available.add('unchanged');
        // A press evaluates the previous state before changing any input.
        if(rule.mode!=='enter'||rule.trigger!=='press') available.add('hit');
      }
      break;
    }
    for(const row of table.rows) available.add(row.branches[0]!);
    if(available.size===(rule.mode==='enter'?3:2)) break;
    remaining-=table.total;
  }
  return available;
}

export function projectPolicies(p:StudioProject,groups=p.rules.groups) {
  return eventPolicies(groups,p.rules.retention.map(r=>r.value),
    p.rules.policies.map(d=>({...d,id:d.door})));
}

// A power-down rule can run but request() rejects its new requests.
// Keep both branches whenever the condition table is incomplete.
function poweredBranches(rule:VehicleRule) {
  if(rule.trigger!=='power') return;
  const table=decisionTable(rule);
  const index=table.dimensions.findIndex(d=>d.kind==='power');
  if(table.unchecked || index<0) return;
  return new Set(table.rows.filter(row=>row.values[index]===true).map(row=>row.branch));
}

type Candidate={rule:VehicleRule;hit:Intent[];miss:Intent[]};
type Slot={subject:string;target:string;items:Candidate[]};

function candidates(rule:VehicleRule) {
  const map=new Map<string,Candidate>();
  for(const branch of ['hit','miss'] as const) for(const op of rule[branch]) {
    if(op.kind==='open'||op.kind==='close') continue;
    const entry=map.get(op.id)??{rule,hit:[],miss:[]};
    entry[branch].push(op);
    map.set(op.id,entry);
  }
  return map;
}

// Losing a decision still exercises a rule branch. Only the winning
// proposal can supply a door, request, lamp, or release route.
function routes(p:StudioProject,model:EventPolicies) {
  const buttons=new Map(p.rules.inputs.map(i=>[i.button,i.group]));
  const callable=new Set<string>(),releases=new Set<string>();
  const branches=new Map<string,Set<Branch>>();
  const slots=new Map<string,Slot>();
  const retain=(op:Intent,powered:boolean)=>{
    if(op.kind==='release') releases.add(op.id);
    if(op.kind==='request' && powered) callable.add(op.id);
  };

  // A partial or history-dependent table cannot prove that a competing
  // proposal always wins. Keep all individually possible routes.
  function fallback({rule,hit,miss}:Candidate) {
    const powered=poweredBranches(rule);
    for(const branch of branches.get(rule.id)!) if(branch!=='unchanged')
      for(const op of branch==='hit'?hit:miss) retain(op,!powered||powered.has(branch));
  }

  for(const rule of p.rules.logic) {
    const possible=possibleBranches(rule,model);
    branches.set(rule.id,possible);
    const actions=candidates(rule);
    // A direct binding always loses to an explicit operation on the same
    // group, even when a different rule makes the joint table incomplete.
    if(rule.trigger==='press' && possible.size) for(const subject of rule.scope) {
      const target=buttons.get(subject);
      const item=target && actions.get(target);
      if(item && [...possible].every(b=>b!=='unchanged' && item[b].length)) buttons.delete(subject);
    }
    // Bound the cross product on wide imported rules. A skipped comparison
    // can only retain extra routes, never hide a live one.
    if(rule.scope.length*actions.size>sampleBudget) {
      for(const item of actions.values()) fallback(item);
      continue;
    }
    for(const subject of rule.scope) for(const [target,item] of actions) {
      const key=rule.trigger+'/'+subject+'/'+target;
      const slot=slots.get(key)??{subject,target,items:[]};
      slot.items.push(item);
      slots.set(key,slot);
    }
  }

  for(const {subject,target,items} of slots.values()) {
    const rules=items.map(i=>i.rule);
    const table=sampleEvent(rules,subject,model);
    if(table.unchecked || table.rows.some(r=>r.dynamic)) {
      for(const item of items) fallback(item);
      continue;
    }
    const direct=rules[0]!.trigger==='press' && buttons.get(subject)===target;
    if(direct) buttons.delete(subject);
    for(const row of table.rows) {
      const proposals:{intent:Intent;priority:number}[]=[];
      if(direct) proposals.push({intent:{kind:'request',id:target},priority:-1});
      items.forEach((item,i)=>{
        const branch=row.branches[i]!;
        if(branch!=='unchanged') for(const intent of item[branch])
          proposals.push({intent,priority:item.rule.priority});
      });
      if(proposals.length) for(const winner of resolveIntents(proposals).winners)
        retain(winner.intent,row.powered);
    }
  }
  for(const id of buttons.values()) callable.add(id);
  return {callable,releases,branches};
}

export function requestRoutes(p:StudioProject) {
  let policies=projectPolicies(p);
  // Removing unused groups can also make dependent predicates impossible.
  // Always start with all suppliers. On deep chains stop conservatively,
  // leaving any unresolved routes for actual verification.
  const maxPasses=8;
  for(let pass=1;;pass++) {
    const {callable,releases,branches}=routes(p,policies);
    const groups=p.rules.groups.filter(g=>policies.groups.has(g.id) && callable.has(g.id));
    if(groups.length===policies.groups.size || pass===maxPasses) return {policies,releases,branches};
    policies=projectPolicies(p,groups);
  }
}
