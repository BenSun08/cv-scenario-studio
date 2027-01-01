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
        if(later.kind==='withdraw' && later.instance===kept.instance ||
           later.kind==='off' && later.subject===channel) survives=false;
      }
      if(survives) return [...new Set([removed,kept,release,e])].sort((a,b)=>a.id-b.id);
    }
  }
  return [];
}

function subjectActive(sim:Simulation,r:Retention) {
  switch(r.kind) {
    case 'door': return ['open','opening','closing'].includes(sim.door(r.id).phase);
    case 'switch':return sim.switches.includes(r.id);
    case 'feedback':return sim.demands.some(d=>d.group===r.id)||sim.tones.some(t=>t.group===r.id);
    case 'active':case 'waiting':return sim.requests.some(q=>q.group===r.id && q.pending===(r.kind==='waiting'));
  }
}

// Observe the particular object at real power transitions. A power cycle
// with no state to retain cannot exercise a non-default retention policy.
function powerProbe(policy:Retention) {
  let down:Event|undefined;
  let found:Event[]=[];
  let applies=false;
  const retained=new Set<number>();
  const probe:CommandProbe=(sim,action,when)=>{
    if(found.length || action.kind!=='power') return;
    if(when==='before') {
      applies=sim.power!==action.on && (action.on?!!down:subjectActive(sim,policy));
      return;
    }
    if(!applies) return;
    let index=sim.events.length-1;
    while(index>=0 && sim.events[index]!.kind!=='power') index--;
    const event=sim.events[index]!;
    if(!action.on) {
      const stored=policy.kind==='door'?
        (policy.resume==='check'?!!sim.door(policy.id).resume:!sim.door(policy.id).auto):subjectActive(sim,policy);
      down=stored?event:undefined;
      retained.clear();
      if(stored && policy.clock==='continue' && policy.kind==='feedback') {
        for(const d of sim.demands) if(d.group===policy.id) retained.add(d.id);
        for(const t of sim.tones) if(t.group===policy.id) retained.add(t.request);
      }
    } else if(down) {
      const resumed=sim.events.slice(event.id).filter(e=>e.subject===policy.id &&
        ['resumed','rejected','on','accepted','released'].includes(e.kind));
      const expired=sim.events.slice(down.id,event.id-1).find(e=>{
        if(policy.kind==='waiting') return e.subject===policy.id && e.kind==='expired';
        if(policy.kind==='active') return e.subject===policy.id && e.kind==='released' && e.value==='elapsed';
        return e.instance!==null && retained.has(e.instance) &&
          (lampExpiry(sim.events,e) || e.kind==='quiet' && e.task>0 && e.subject===policy.id);
      });
      if(subjectActive(sim,policy)||resumed.length || expired || policy.kind==='door' && policy.resume==='wait')
        found=[down,...expired?[expired]:[],event,...resumed.slice(0,4)];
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
