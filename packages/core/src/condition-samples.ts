import type { Condition, Customer, PassengerGroup, StateTest, VehicleRule } from './customer';
import { conditionHolds } from './condition';

export function visitTests(c:Condition,visit:(test:StateTest)=>void) {
  if (c.kind==='all' || c.kind==='any') for (const t of c.tests) visitTests(t,visit);
  else if (c.kind==='not') visitTests(c.test,visit);
  else if ('on' in c || 'phase' in c) visit(c);
}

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

export function eventPolicies(groups:Pick<PassengerGroup,'id'|'at'|'clear'>[],retention:Customer['retention']) {
  return {
    groups:new Map(groups.map(g=>[g.id,g])),
    keep:new Map(retention.map(r=>[r.kind+'/'+r.id,r.resume])),
    resumesWaiting:retention.some(r=>r.kind==='waiting' && r.resume==='check'),
    resumesLight:retention.some(r=>r.kind==='feedback'),
  };
}
export type EventPolicies=ReturnType<typeof eventPolicies>;

// Simulate a power edge from one shared pre-event row. Power-up preserves
// switches (even changes made while off), sensors never change here, and
// power loss can only remove a switch. Restoring motion and rechecking
// pending permits can require history beyond the state predicates.
function powerEdge(raw:Map<string,Value>,dims:Map<string,Dimension>,policies?:EventPolicies) {
  const on=raw.get('power')===true;
  const before=new Map(raw), after=new Map(raw);
  let dynamic=false;
  before.set('power',!on);
  for (const [key,axis] of dims) {
    const value=raw.get(key)!;
    if (axis.kind==='switch' && !on && !policies?.keep.has(key)) after.set(key,false);
    if (axis.kind==='light') {
      if (on) {
        before.set(key,false);
        if (policies?.resumesLight || policies?.resumesWaiting) dynamic=true;
        else after.set(key,false);
      } else after.set(key,false);
    }
    if (axis.kind==='door') {
      if (value==='opening'||value==='closing') (on?before:after).set(key,'stopped');
      if (on && (policies?.keep.get(key)==='check' || policies?.resumesWaiting)) dynamic=true;
      else if (on) after.set(key,before.get(key)!);
    }
    if (axis.kind==='request') {
      const kept=policies?.keep.get((value==='waiting'?'waiting/':'active/')+axis.id);
      if (!kept) after.set(key,'inactive');
      if (on) {
        before.set(key,after.get(key)!);
        if (policies?.keep.get('waiting/'+axis.id)==='check') dynamic=true;
      }
    }
  }
  return {before,after,dynamic};
}

// A conflict requires simultaneous proposals on ONE subject. Constrain the
// trigger before sampling so impossible phases never consume the row budget.
// An immediate reversal can supersede an in-flight motion before reconcile.
export function sampleEvent(rules:VehicleRule[],subject:string,policies?:EventPolicies) {
  const {trigger}=rules[0]!;
  const conditions=rules.map(r=>r.when);
  const dims=dimensions(conditions,trigger);
  const groups=policies?.groups;
  if (trigger==='power' && !dims.has('power'))
    dims.set('power',{kind:'power',id:'vehicle',values:[false,true]});
  const motion=trigger==='opening'||trigger==='closing';
  const arrival=trigger==='opened'||trigger==='closed';
  const door='door/'+subject;
  const axis=dims.get(door);
  if (axis && arrival) axis.values=[trigger==='opened'?'open':'closed'];
  if (axis && motion) axis.values=[trigger,trigger==='opening'?'closing':'opening'];

  // Simulation calls doorEvent before evaluating transition rules.
  // Pending requests are not included in this automatic release.
  if (groups) for (const axis of dims.values()) if (axis.kind==='request') {
    const group=groups.get(axis.id);
    if (group?.at===trigger && group.clear.includes(subject)) axis.values=['inactive','waiting'];
  }

  // Conditions share a single preceding state. A press is evaluated before
  // the default request. A switch or sensor writes only its own input first.
  const past=dimensions(rules.filter(r=>r.mode==='enter').map(r=>r.when),'power');
  for (const [key,prior] of past) {
    if (trigger==='press' || trigger==='switch' || trigger==='sensor') {
      if (key!==trigger+'/'+subject) continue;
    } else if (arrival) {
      if (key===door) prior.values=[trigger==='opened'?'opening':'closing'];
      else if (trigger==='closed'||(prior.kind!=='request'&&prior.kind!=='light')) continue;
    } else if (trigger==='power') continue;
    dims.set('previous/'+key,prior);
  }
  return sample(dims,values=>{
    const edge=trigger==='power'?powerEdge(values,dims,policies):undefined;
    const current=(t:StateTest)=>matches(t,(edge?.after??values).get(field(t))!);
    const previous=(t:StateTest)=>{
      const key=field(t);
      if (edge) return matches(t,edge.before.get(key)!);
      return matches(t,values.get('previous/'+key)??values.get(key)!);
    };
    const branches=rules.map(r=>!conditionHolds(r.when,current)?'miss':
      r.mode==='enter' && conditionHolds(r.when,previous)?'unchanged':'hit');
    return {branches,dynamic:!!edge?.dynamic || (motion && !!axis && values.get(door)!==trigger)};
  },conditions);
}
