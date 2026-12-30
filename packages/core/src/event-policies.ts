import type { Customer, PassengerGroup, ServiceDoor, StateTest } from './customer';

export type ConditionValue = boolean | string;
export type Dimension = {kind:StateTest['kind'];id:string;values:ConditionValue[]};

type DoorInputs=Pick<ServiceDoor,'id'|'inside'|'outside'>;
type GroupInputs=Pick<PassengerGroup,'id'|'at'|'clear'|'operate'|'lights'|'requires'>;

export function eventPolicies(groups:GroupInputs[],retention:Customer['retention'],doors:DoorInputs[]) {
  const gates=new Map(doors.map(d=>[d.id,d]));
  const channels=new Map<string,{group:string;residual:boolean}[]>();
  const active=new Set<string>(), waiting=new Set<string>();
  for (const g of groups) {
    // An accepted door-only request is consumed by accept() before
    // transition rules run. Only a timed residual can outlive that release.
    if (!g.operate || g.clear.length) active.add(g.id);
    const input=g.operate && gates.get(g.operate.door)?.[g.operate.source];
    if (input?.memory && (input.requires.length || g.requires.length)) waiting.add(g.id);
    for (const lamp of g.lights) if (active.has(g.id) || lamp.residual) {
      const list=channels.get(lamp.channel)??[];
      list.push({group:g.id,residual:lamp.residual});
      channels.set(lamp.channel,list);
    }
  }
  return {
    active,waiting,channels,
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
export function powerEdge(raw:Map<string,ConditionValue>,dims:Map<string,Dimension>,policies?:EventPolicies) {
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
