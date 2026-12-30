import type { Condition, StateTest, VehicleRule } from './customer';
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

export function sampleConditions(conditions:Condition[],trigger:VehicleRule['trigger']) {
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
