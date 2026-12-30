import type { Intent, VehicleRule } from './customer';
import { sampleEvent, type ClearPolicies } from './condition-samples';

// One resolution policy for live events, preflight and decision tables.
// A tie matters only between different actions at the winning priority.
export function resolveIntents<T extends {priority:number;intent:Intent}>(items:T[]) {
  const best=items.reduce((n,item)=>Math.max(n,item.priority),-Infinity);
  const winners=items.filter(item=>item.priority===best);
  const conflict=winners.some(item=>item.intent.kind!==winners[0]!.intent.kind);
  return {best,winners,conflict};
}

type Candidate={rule:VehicleRule;intent:Intent;branch:boolean;priority:number};
type Arbitration={target:string;rules:string[];partial:boolean};

function possibleTie(items:Candidate[]) {
  const kinds=new Map<number,string>();
  for (const {priority,intent} of items) {
    const kind=kinds.get(priority);
    if (kind && kind!==intent.kind) return true;
    kinds.set(priority,intent.kind);
  }
  return false;
}

function identicalTie(winners:Candidate[]) {
  const first=new Map<string,Candidate>();
  for (const item of winners) {
    const key=JSON.stringify([item.branch,item.rule.when]);
    const earlier=first.get(key);
    if (earlier && earlier.intent.kind!==item.intent.kind) return [earlier.rule.id,item.rule.id];
    first.set(key,item);
  }
}

function inspect(subject:string,items:Candidate[],staticOnly:boolean,groups?:ClearPolicies):Arbitration|undefined {
  if (!possibleTie(items)) return;
  const rules=[...new Set(items.map(i=>i.rule))];
  if (rules.length===1) return;
  const target=items[0]!.intent.id;
  const positions=new Map(rules.map((r,i)=>[r,i]));
  const current=sampleEvent(rules,subject,groups);
  let partial=!!current.unchecked;
  for (const {branches,interrupted} of current.rows) {
    const proposals=items.filter(i=>branches[positions.get(i.rule)!]===(i.branch?'hit':'miss'));
    const {winners,conflict}=resolveIntents(proposals);
    if (!conflict) continue;
    // A reversal requires a separate input or protection. Confirm in replay.
    if (interrupted) {partial=true; continue;}
    // Keep the M3 file boundary. Different predicates are checked in
    // Studio and again before any domain handler mutates live state.
    if (staticOnly && !identicalTie(winners)) continue;
    return {target,rules:[...new Set(winners.map(i=>i.rule.id))],partial:false};
  }
  if (current.unchecked) {
    // Keep the structural guard on identical top predicates even outside
    // the enumeration budget. Never promote a masked, lower-priority pair.
    const direct=identicalTie(resolveIntents(items).winners);
    if (direct) return {target,rules:direct,partial:false};
  }
  if (partial) return {target,rules:rules.map(r=>r.id),partial:true};
}

// An edit can leave a group entirely and expose a tie between the
// remaining lower-priority rules. Check both before and after slots.
export function priorityIssues(rules:VehicleRule[],focus?:string|VehicleRule,staticOnly=false,policies?:ClearPolicies) {
  const id=typeof focus==='string'?focus:focus?.id;
  const affected=new Set<string>();
  const slot=(r:VehicleRule,subject:string,target:string)=>JSON.stringify([r.trigger,subject,target]);
  if (typeof focus==='object') for (const subject of focus.scope)
    for (const intent of [...focus.hit,...focus.miss]) affected.add(slot(focus,subject,intent.id));
  const groups=new Map<string,{subject:string;items:Candidate[]}>();
  for (const rule of rules) for (const subject of rule.scope) for (const branch of [true,false]) {
    for (const intent of branch?rule.hit:rule.miss) {
      const key=slot(rule,subject,intent.id);
      if (rule.id===id) affected.add(key);
      const group=groups.get(key)??{subject,items:[]};
      group.items.push({rule,intent,branch,priority:rule.priority});
      groups.set(key,group);
    }
  }
  const issues:Arbitration[]=[];
  for (const [key,{subject,items}] of groups) {
    if (focus && !affected.has(key)) continue;
    const issue=inspect(subject,items,staticOnly,policies);
    if (issue) issues.push(issue);
  }
  return issues;
}
