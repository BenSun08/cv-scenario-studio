import { byId, type DemoFlow, type Simulation, type VehicleEvent } from '@cv/core';
import type { CommandProbe } from '@cv/scenario';
import type { StudioProject } from './engineering';
import { concurrentBindings, holdCode } from './targets';
import type { BranchGoal, RunRecord } from './verification-contract';

type Event=VehicleEvent;
type Retention=StudioProject['rules']['retention'][number]['value'];

export function fact({id,step,at,kind,subject,value,previous}:Event):RunRecord['events'][number] {
  return {id,step,at,kind,subject,value,previous};
}

// Both reasons were present on the *same open door*. After releasing
// one there must be no countdown until release of the last reason.
function releaseOrder(events:readonly Event[],initial:DemoFlow['initial'],door:string,
  goal:Extract<BranchGoal,{branch:'holds'}>) {
  const first=holdCode(goal.first),last=holdCode(goal.last);
  let open=initial.open.includes(door);
  let one:Event|undefined, two:Event|undefined;
  for(const e of events) {
    if (e.kind==='power' && e.previous!==e.value) {one=two=undefined;continue;}
    if (e.subject!==door) continue;
    if (e.kind==='opened') open=true;
    if (['closing','closed','opening','stopped','takeover'].includes(e.kind)) {
      one=two=undefined;
      if(e.kind!=='takeover') open=false;
    }
    if (!open) continue;
    if (e.kind==='held') {
      const before=String(e.previous).split(','),after=String(e.value).split(',');
      if (before.includes(first) && before.includes(last) && !after.includes(first) && after.includes(last)) {
        one=e;two=undefined;
      } else if (one && before.includes(last) && !e.value) two=e;
      else if (after.includes(first) || !after.includes(last)) one=two=undefined;
    }
    if(e.kind==='timer') {
      if(one && two && e.parents.includes(two.id) && e.at===two.at) return [one,two,e];
      one=two=undefined;
    }
  }
  return [];
}

// A scheduled lamp withdrawal points back to that instance's demand
// or last retime. A forced clear or a power cut has a different cause.
function lampExpiry(events:readonly Event[],e:Event) {
  const cause=events[(e.parents[0]??0)-1];
  return e.kind==='withdraw' && e.task>0 && cause?.instance===e.instance &&
    cause.subject===e.subject && (cause.kind==='demand' || cause.kind==='retime');
}

// Match distinct owners of the same lamp. A global clear that withdraws
// both in a single transaction is not a surviving concurrent demand.
function concurrent(p:StudioProject,events:readonly Event[],channel:string) {
  const groups=new Map(concurrentBindings(p).flatMap(({group,lights})=>lights.map(l=>[l.id,group.id] as const)));
  const active=new Map<number,Event>();
  let lit=false;
  for(const e of events) {
    if(e.subject===channel && (e.kind==='on'||e.kind==='off')) lit=e.kind==='on';
    if(e.value!==channel || e.instance===null || !groups.has(e.subject)) continue;
    if(e.kind==='demand') active.set(e.instance,e);
    if(e.kind!=='withdraw') continue;
    const removed=active.get(e.instance);
    active.delete(e.instance);
    if(!lit || !removed) continue;
    const release=events[(e.parents[0]??0)-1];
    const ended=release?.kind==='released' && release.subject===groups.get(e.subject);
    if(!release || (!ended && !lampExpiry(events,e))) continue;
    for(const kept of active.values()) {
      if(groups.get(kept.subject)===groups.get(removed.subject)) continue;
      let survives=true;
      for(let i=e.id;i<events.length && events[i]!.at===e.at;i++) {
        const later=events[i]!;
        // DemoRun observes between ordered inputs, even at the same time.
        // Coincident physical expiries settle together before the next input.
        if(e.task ? !later.task : later.task || later.command!==e.command) break;
        if(later.kind==='withdraw' && later.instance===kept.instance ||
           later.kind==='off' && later.subject===channel) survives=false;
      }
      if(survives) return [...new Set([removed,kept,release,e])].sort((a,b)=>a.id-b.id);
    }
  }
  return [];
}

// Instance numbers come from the same per-run serial for requests and
// lamp demands. A tone is owned by its originating request.
function instances(sim:Simulation,policy:Retention) {
  const ids=new Set<number>();
  if(policy.kind==='feedback') {
    for(const d of sim.demands) if(d.group===policy.id) ids.add(d.id);
    for(const t of sim.tones) if(t.group===policy.id) ids.add(t.request);
  } else if(policy.kind==='active' || policy.kind==='waiting') {
    for(const r of sim.requests)
      if(r.group===policy.id && r.pending===(policy.kind==='waiting')) ids.add(r.id);
  }
  return ids;
}

function expiryCause(sim:Simulation,policy:Retention,e:Event) {
  if(!e.task) return;
  if(policy.kind==='feedback') {
    // A continuing request can expire even while its feedback clock is
    // frozen. Tones share that request ID, including in a silent gap.
    // A lamp has its own ID and must actually be withdrawn by the owner.
    const owner=e.kind==='withdraw'?sim.events[(e.parents[0]??0)-1]:e;
    if(owner?.kind==='released' && owner.subject===policy.id && owner.value==='elapsed') return owner;
  }
  if(policy.clock!=='continue') return;
  if(policy.kind==='waiting' && e.kind==='expired') return e;
  if(policy.kind==='active' && e.kind==='released' && e.value==='elapsed') return e;
  if(policy.kind==='feedback' && (lampExpiry(sim.events,e) ||
    e.kind==='quiet' && e.value===byId(sim.order.groups,policy.id).sound?.count)) return e;
}

// Use only the original instance, including when a power rule immediately
// creates another request in the same group. A clear is never a timer expiry.
function powerEvidence(sim:Simulation,policy:Retention,held:Set<number>,down:Event,up:Event) {
  const during=sim.events.slice(down.id,up.id-1);
  const onReturn=sim.events.slice(up.id);
  if(policy.kind==='switch') {
    const lost=during.some(e=>e.kind==='switched' && e.subject===policy.id && !e.value);
    return !lost && sim.switches.includes(policy.id)?[down,up]:[];
  }
  if(policy.kind==='door') {
    if(policy.resume==='wait') return [down,up];
    const resumed=onReturn.find(e=>e.subject===policy.id && e.parents.includes(up.id) &&
      (e.kind==='resumed'||e.kind==='rejected'));
    return resumed?[down,up,resumed]:[];
  }
  const same=(e:Event)=>e.instance!==null && held.has(e.instance);
  for(const e of during) if(same(e)) {
    const cause=expiryCause(sim,policy,e);
    if(cause) return cause===e?[down,e,up]:[down,cause,e,up];
  }
  if(policy.kind==='feedback')
    return [...instances(sim,policy)].some(id=>held.has(id))?[down,up]:[];
  const resume=onReturn.find(e=>e.kind==='resumed' && e.subject===policy.id && same(e));
  return resume?[down,up,resume]:[];
}

function powerProbe(policy:Retention) {
  let down:Event|undefined;
  let found:Event[]=[];
  let transition=false;
  let held=new Set<number>();
  const probe:CommandProbe=(sim,action,when)=>{
    if(found.length || action.kind!=='power') return;
    if(when==='before') {
      transition=sim.power!==action.on;
      if(transition && !action.on) {
        held=instances(sim,policy);
        if(policy.kind==='door') transition=['open','opening','closing'].includes(sim.door(policy.id).phase);
        else if(policy.kind==='switch') transition=sim.switches.includes(policy.id);
      }
      return;
    }
    if(!transition) return;
    let index=sim.events.length-1;
    while(index>=0 && sim.events[index]!.kind!=='power') index--;
    const event=sim.events[index]!;
    if(!action.on) {
      const after=instances(sim,policy);
      for(const id of held) if(!after.has(id)) held.delete(id);
      const stored=policy.kind==='door'?
        (policy.resume==='check'?!!sim.door(policy.id).resume:!sim.door(policy.id).auto):
        policy.kind==='switch'?sim.switches.includes(policy.id):held.size>0;
      down=stored?event:undefined;
    } else if(down) {
      found=powerEvidence(sim,policy,held,down,event);
      down=undefined;
    }
  };
  return {probe,read:()=>found};
}

export function observeBranch(p:StudioProject,goal:BranchGoal,sequence:DemoFlow) {
  const power=goal.branch==='power'?powerProbe(byId(p.rules.retention,goal.rule).value):undefined;
  function read(events:readonly Event[]):Event[] {
    const key=goal.rule;
    switch(goal.branch) {
      case 'power':return power!.read();
      case 'shared':return concurrent(p,events,key);
      case 'holds':return releaseOrder(events,sequence.initial,byId(p.rules.policies,key).door,goal);
      case 'takeover':{
        const {door}=byId(p.rules.policies,key);
        return events.filter(e=>e.kind==='takeover' && e.subject===door && e.previous===goal.from && e.value===goal.to).slice(0,1);
      }
      default:return events.filter(e=>e.kind==='rule' && e.subject===key && e.value===goal.branch).slice(0,1);
    }
  }
  return {probe:power?.probe,read};
}
