import type { Customer, PassengerGroup, ServiceDoor, StateTest } from './customer';

export type ConditionValue = boolean | string;
export type Dimension = {kind:StateTest['kind'];id:string;values:ConditionValue[]};

type DoorInputs=Pick<ServiceDoor,'id'|'inside'|'outside'|'holds'|'sensor'>;
type GroupInputs=Pick<PassengerGroup,'id'|'at'|'clear'|'operate'|'lights'|'requires'|'repeat'|'whenOpenMs'>;
type Supplier={group:string;residual:boolean;follows:boolean};

export function eventPolicies(groups:GroupInputs[],retention:Customer['retention'],doors:DoorInputs[]) {
  const gates=new Map(doors.map(d=>[d.id,d]));
  const channels=new Map<string,Supplier[]>();
  const keep=new Map(retention.map(r=>[r.kind+'/'+r.id,r.resume]));
  const active=new Set<string>(), waiting=new Map<string,PassengerGroup['requires']>();
  for (const g of groups) {
    // An accepted door-only request is consumed by accept() before
    // transition rules run. Only a timed residual can outlive that release.
    if (!g.operate || g.clear.length) active.add(g.id);
    const input=g.operate && gates.get(g.operate.door)?.[g.operate.source];
    if (input?.memory && (input.requires.length || g.requires.length))
      waiting.set(g.id,[...g.requires,...input.requires]);
    for (const lamp of g.lights) if (active.has(g.id) || lamp.residual) {
      const list=channels.get(lamp.channel)??[];
      // Independent expiry, a refreshed short request, or a power loss
      // that retains only the request may leave an active owner unlit.
      const follows=!lamp.ms && !(g.whenOpenMs && g.repeat.retime && !lamp.retime) &&
        !(keep.has('active/'+g.id) && !keep.has('feedback/'+g.id));
      list.push({group:g.id,residual:lamp.residual,follows});
      channels.set(lamp.channel,list);
    }
  }
  return {
    gates,active,waiting,channels,
    groups:new Map(groups.map(g=>[g.id,g])),
    keep,
    resumesWaiting:retention.some(r=>r.kind==='waiting' && r.resume==='check'),
    resumesLight:retention.some(r=>r.kind==='feedback'),
  };
}
export type EventPolicies=ReturnType<typeof eventPolicies>;

// switch rules run before reevaluate(). At a later press or door edge,
// an eligible request has been accepted unless the order pauses it.
export function stillWaiting(policies:EventPolicies,values:Map<string,ConditionValue>) {
  for (const [key,state] of values) if (state==='waiting' && key.startsWith('request/')) {
    const id=key.slice('request/'.length);
    if (policies.keep.get('waiting/'+id)==='wait') continue;
    if (policies.waiting.get(id)?.every(s=>values.get('switch/'+s.id)===s.on)) return false;
  }
  return true;
}

// Every lit channel needs at least one compatible supplier. A dark
// channel also rules out all owners that must keep it lit, including
// owners referenced indirectly through a second channel. Missing axes
// remain unknown. A residual timer may continue after its owner clears.
export function consistentFeedback(policies:EventPolicies,lights:string[],
  value:(key:string)=>ConditionValue|undefined,clears?:(group:string)=>boolean) {
  const dark=new Set<string>();
  for (const key of lights) if (value(key)===false) {
    for (const source of policies.channels.get(key.slice('light/'.length))??[]) if (source.follows) {
      if (value('request/'+source.group)==='request') return false;
      dark.add(source.group);
    }
  }
  for (const key of lights) if (value(key)===true) {
    const sources=policies.channels.get(key.slice('light/'.length))??[];
    if (!sources.some(s=>{
      if (s.residual) return true;
      if (clears?.(s.group) || dark.has(s.group)) return false;
      const state=value('request/'+s.group);
      return state===undefined || state==='request';
    })) return false;
  }
  return true;
}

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
