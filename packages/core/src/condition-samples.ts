import type { Condition, StateTest, VehicleRule } from './customer';
import { conditionHolds } from './condition';
import { powerEdge, type Dimension, type EventPolicies, type ConditionValue as Value } from './event-policies';
export { eventPolicies, type ConditionValue, type Dimension, type EventPolicies } from './event-policies';

export function visitTests(c:Condition,visit:(test:StateTest)=>void) {
  if (c.kind==='all' || c.kind==='any') for (const t of c.tests) visitTests(t,visit);
  else if (c.kind==='not') visitTests(c.test,visit);
  else if ('on' in c || 'phase' in c) visit(c);
}

const rowLimit = 128;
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

function matches(test:StateTest,value:Value) {
  if (test.kind==='door') return test.phase===value;
  if (test.kind==='request' || test.kind==='waiting') return (test.kind===value)===test.on;
  return value===test.on;
}

// On a wide table, seed a few candidate rows from the conditions. Treat
// these only as inputs to the ordinary evaluator. Never assert reachability
// from equal predicates or assign values outside the event's own axes.
function suggest(c:Condition,want:boolean,axes:Map<string,Dimension>,values:Map<string,Value>) {
  if ('tests' in c) {
    for (const child of c.tests) suggest(child,want,axes,values);
    return;
  }
  if ('test' in c) return suggest(c.test,!want,axes,values);
  const key=field(c);
  for (const k of [key,'previous/'+key]) {
    const expected=k===key?want:!want;
    const choice=axes.get(k)?.values.find(v=>matches(c,v)===expected);
    if (choice!==undefined) values.set(k,choice);
  }
}

function sample<T>(dims:Map<string,Dimension>,row:(values:Map<string,Value>)=>T,hints?:Condition[]) {
  const totals = [...dims.values()].reduce((n,axis)=>n*axis.values.length,1);
  const total = Number.isSafeInteger(totals)?totals:Infinity;
  const count = Math.min(total,rowLimit);
  const rows:T[]=[];
  const seen=total>count && hints?new Set<string>():undefined;
  function append(values:Map<string,Value>) {
    if (seen) {
      const key=JSON.stringify([...values.values()]);
      if (seen.has(key)) return;
      seen.add(key);
    }
    rows.push(row(values));
  }
  // Reserve at most a quarter of the budget for hints. Fill the rest
  // with distinct combinations, even if several rules suggest the same row.
  if (seen) for (const hint of hints!.slice(0,rowLimit/8)) for (const want of [true,false]) {
    const values=new Map([...dims].map(([key,axis])=>[key,axis.values[0]!]));
    suggest(hint,want,dims,values);
    append(values);
  }
  for (let n=0;rows.length<count;n++) {
    let index=n;
    const values = new Map<string,Value>();
    for (const [key,axis] of dims) {
      values.set(key,axis.values[index%axis.values.length]!);
      index = Math.floor(index/axis.values.length);
    }
    append(values);
  }
  return {dimensions:[...dims.values()],total,unchecked:total-count,rows};
}

// The editor displays all combinations, including those needing a live check.
export function sampleConditions(conditions:Condition[],trigger:VehicleRule['trigger']) {
  return sample(dimensions(conditions,trigger),values=>({
    values:[...values.values()],
    results:conditions.map(c=>conditionHolds(c,t=>matches(t,values.get(field(t))!))),
  }));
}

// A conflict requires simultaneous proposals on ONE subject. Constrain the
// trigger before sampling so impossible phases never consume the row budget.
// An immediate reversal can supersede an in-flight motion before reconcile.
export function sampleEvent(rules:VehicleRule[],subject:string,policies?:EventPolicies) {
  const {trigger}=rules[0]!;
  const conditions=rules.map(r=>r.when);
  const dims=dimensions(conditions,trigger);
  if (trigger==='power' && !dims.has('power'))
    dims.set('power',{kind:'power',id:'vehicle',values:[false,true]});
  const motion=trigger==='opening'||trigger==='closing';
  const arrival=trigger==='opened'||trigger==='closed';
  const door='door/'+subject;
  const axis=dims.get(door);
  if (axis && arrival) axis.values=[trigger==='opened'?'open':'closed'];
  if (axis && motion) axis.values=[trigger,trigger==='opening'?'closing':'opening'];

  // doorEvent runs before evaluation. A full-open arrival can withdraw
  // existing demand, never accept a new request or activate another lamp.
  const clears=(id:string)=>{
    const g=policies?.groups.get(id);
    return g?.at===trigger && g.clear.includes(subject);
  };
  const released=new Set<string>();
  if (policies) for (const [key,axis] of dims) {
    if (axis.kind==='request') {
      axis.values=['inactive'];
      if (policies.active.has(axis.id)) {
        if (clears(axis.id)) released.add(key);
        else axis.values.push('request');
      }
      if (policies.waiting.has(axis.id)) axis.values.push('waiting');
    }
    if (axis.kind==='light') {
      const sources=policies.channels.get(axis.id)??[];
      const ends=(s:typeof sources[number])=>!s.residual && clears(s.group);
      if (sources.some(ends)) released.add(key);
      if (sources.every(ends)) axis.values=[false];
    }
  }

  // Conditions share a single preceding state. A press is evaluated before
  // the default request. A switch or sensor writes only its own input first.
  const past=dimensions(rules.filter(r=>r.mode==='enter').map(r=>r.when),'power');
  for (const [key,prior] of past) {
    if (trigger==='press' || trigger==='switch' || trigger==='sensor') {
      if (key!==trigger+'/'+subject) continue;
    } else if (arrival) {
      if (key===door) prior.values=[trigger==='opened'?'opening':'closing'];
      else if (!released.has(key)) continue;
      else if (prior.kind==='request') prior.values=['inactive','request'];
    } else if (trigger==='power') continue;
    dims.set('previous/'+key,prior);
  }
  return sample(dims,values=>{
    const edge=trigger==='power'?powerEdge(values,dims,policies):undefined;
    const current=(t:StateTest)=>matches(t,(edge?.after??values).get(field(t))!);
    const previous=(t:StateTest)=>{
      const key=field(t);
      if (edge) return matches(t,edge.before.get(key)!);
      const now=values.get(key)!;
      if (arrival && (now==='waiting' || now===true)) return matches(t,now);
      return matches(t,values.get('previous/'+key)??now);
    };
    const branches=rules.map(r=>!conditionHolds(r.when,current)?'miss':
      r.mode==='enter' && conditionHolds(r.when,previous)?'unchanged':'hit');
    return {branches,dynamic:!!edge?.dynamic || (motion && !!axis && values.get(door)!==trigger)};
  },conditions);
}
