import type { Intent, VehicleRule } from './customer';
import { sampleConditions } from './condition-samples';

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

// A current condition can be true without a new entry. Evaluate all enter
// guards against one common previous state, never independent skip flags.
function inspect(target:string,items:Candidate[],staticOnly:boolean):Arbitration|undefined {
  if (!possibleTie(items)) return;
  const rules=[...new Set(items.map(i=>i.rule))];
  if (rules.length===1) return;
  // Identical predicates at the top are checked even beyond the sample
  // budget. A potentially stronger proposal needs the joint table below.
  const direct=identicalTie(resolveIntents(items).winners);
  if (direct) return {target,rules:direct,partial:false};
  const current=sampleConditions(rules.map(r=>r.when),rules[0]!.trigger);
  const enter=rules.filter(r=>r.mode==='enter');
  const previous=sampleConditions(enter.map(r=>r.when),'power');
  const positions=new Map(rules.map((r,i)=>[r,i]));
  const earlier=new Map(enter.map((r,i)=>[r,i]));
  let budget=128;
  for (const state of current.rows) {
    const active=items.filter(i=>state.results[positions.get(i.rule)!]===i.branch);
    if (!possibleTie(active)) continue;
    for (const prior of previous.rows) {
      if (budget===0) return {target,rules:rules.map(r=>r.id),partial:true};
      budget--;
      const proposals=active.filter(i=>!i.branch || i.rule.mode!=='enter' || !prior.results[earlier.get(i.rule)!]);
      const {winners,conflict}=resolveIntents(proposals);
      if (!conflict) continue;
      // Preserve the M3 file reader's boundary. Different predicates are
      // reviewed together in Studio and checked again on each live event.
      if (staticOnly && !identicalTie(winners)) continue;
      return {target,rules:[...new Set(winners.map(i=>i.rule.id))],partial:false};
    }
  }
  if (current.unchecked || previous.unchecked) return {target,rules:rules.map(r=>r.id),partial:true};
}

// An edit can leave a group entirely and expose a tie between the
// remaining lower-priority rules. Check both before and after slots.
export function priorityIssues(rules:VehicleRule[],focus?:string|VehicleRule,staticOnly=false) {
  const id=typeof focus==='string'?focus:focus?.id;
  const affected=new Set<string>();
  const slot=(r:VehicleRule,subject:string,target:string)=>JSON.stringify([r.trigger,subject,target]);
  if (typeof focus==='object') for (const subject of focus.scope)
    for (const intent of [...focus.hit,...focus.miss]) affected.add(slot(focus,subject,intent.id));
  const groups=new Map<string,Candidate[]>();
  for (const rule of rules) for (const subject of rule.scope) for (const branch of [true,false]) {
    for (const intent of branch?rule.hit:rule.miss) {
      const key=slot(rule,subject,intent.id);
      if (rule.id===id) affected.add(key);
      const list=groups.get(key)??[];
      list.push({rule,intent,branch,priority:rule.priority});
      groups.set(key,list);
    }
  }
  const issues:Arbitration[]=[];
  for (const [key,items] of groups) {
    if (focus && !affected.has(key)) continue;
    const issue=inspect(items[0]!.intent.id,items,staticOnly);
    if (issue) issues.push(issue);
  }
  return issues;
}
