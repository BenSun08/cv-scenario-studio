import { eventPolicies, sampleEvent, switchReason, type EventPolicies, type VehicleRule } from '@cv/core';
import { decisionTable, type Branch } from './decision-table';
import type { StudioProject } from './engineering';
import type { BranchGoal, Hold } from './verification-contract';

export const holdCode=(r:Hold)=>r.kind==='sensor'?'sensor':switchReason(r.id);
export function targetKey(g:BranchGoal) {
  const key=g.rule+':'+g.branch;
  if(g.branch==='holds') return key+':'+holdCode(g.first)+'>'+holdCode(g.last);
  if(g.branch==='takeover') return key+':'+g.from+'>'+g.to;
  return key;
}

export type ValidationTarget={key:string;goal:BranchGoal;label:string;device:string;revision:number|null};
const source={manual:'手动',inside:'车内',outside:'车外'};
const power={active:'活动请求',waiting:'暂存请求',feedback:'反馈',door:'门状态',switch:'开关'};
const lamp={bell:'下车请求灯',driver:'司机 STOP 灯',chair:'轮椅灯',stroller:'婴儿车灯',cane:'优先区灯'};

// Union every trigger subject. A partial table cannot rule out an unseen
// state. Fall back to the broader condition table in that case.
function possibleBranches(rule:VehicleRule,policies:EventPolicies) {
  const available=new Set<Branch>();
  let remaining=128;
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

function projectPolicies(p:StudioProject,groups=p.rules.groups) {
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

// A button's default request has priority -1. Remove that route only
// when a rule supersedes it on every possible branch. An explicit request
// can still provide the same source, even from another button or event.
function requestRoutes(p:StudioProject) {
  const model=projectPolicies(p);
  const buttons=new Map(p.rules.inputs.map(i=>[i.button,i.group]));
  const callable=new Set<string>(),releases=new Set<string>();
  const branches=new Map<string,Set<Branch>>();
  for(const rule of p.rules.logic) {
    const possible=possibleBranches(rule,model);
    branches.set(rule.id,possible);
    const powered=poweredBranches(rule);
    const overrides:Set<string>[]=[];
    for(const branch of possible) {
      if(branch==='unchanged') continue;
      const targets=new Set<string>();
      for(const op of rule[branch]) {
        targets.add(op.id);
        if(op.kind==='release') releases.add(op.id);
        if(op.kind==='request' && (!powered||powered.has(branch))) callable.add(op.id);
      }
      overrides.push(targets);
    }
    if(rule.trigger!=='press'||!overrides.length||possible.has('unchanged')) continue;
    for(const id of rule.scope) {
      const group=buttons.get(id);
      if(group && overrides.every(s=>s.has(group))) buttons.delete(id);
    }
  }
  for(const id of buttons.values()) callable.add(id);
  const groups=p.rules.groups.filter(g=>callable.has(g.id));
  const policies=groups.length===p.rules.groups.length?model:projectPolicies(p,groups);
  return {policies,releases,branches};
}

// The same suppliers must qualify for a target and its replay. Immediate
// door requests release all but their residual lights before the next input.
export function concurrentBindings(p:StudioProject,policies=projectPolicies(p)) {
  return [...policies.groups.values()].map(group=>({group,lights:policies.active.has(group.id)
    ?group.lights:group.lights.filter(l=>l.residual)}));
}

// Enumerate the configured targets. Only an actual run can prove a hit.
// Door sources with different close gates must not invent a joint hold.
export function validationTargets(p:StudioProject):ValidationTarget[] {
  const list=new Map<string,ValidationTarget>();
  const names=new Map([...p.devices.switches,...p.rules.groups].map(s=>[s.id,s.name.zh]));
  const info=new Map(p.studio.ruleInfo?.map(i=>[i.owner,i]));
  const doors=new Map(p.vehicle.doors.map((d,i)=>[d.id,(i+1)+' 号门']));
  const label=(id:string)=>names.get(id)??doors.get(id)??id;
  const add=(goal:BranchGoal,title:string,device:string,revision:number|null=null)=>{
    const key=targetKey(goal);
    if(list.size>=16384 && !list.has(key)) throw Error('待证分支超过 16384，未完成覆盖检查');
    list.set(key,{goal,label:title,key,device,revision});
  };
  const {policies,releases,branches}=requestRoutes(p);
  for(const [i,r] of p.rules.logic.entries()) {
    const meta=info.get(r.id);
    const title=meta?.title??'规则 '+(i+1);
    const possible=branches.get(r.id)!;
    const branch=(b:Branch,text:string)=>{
      if(possible.has(b)) add({rule:r.id,branch:b},title+' · '+text,r.id,meta?.revision??1);
    };
    branch('hit','命中');
    branch('miss',r.miss.length?'未命中':'未命中时不动作');
    if (r.mode==='enter') branch('unchanged','保持满足，不重复触发');
  }
  const sources=new Set<string>();
  for(const {operate} of policies.groups.values()) if(operate) sources.add(operate.door+'/'+operate.source);
  for(const d of p.rules.policies) {
    // Initial open doors and manual commands can always supply manual.
    const available=(key:keyof typeof source)=>key==='manual'||sources.has(d.door+'/'+key);
    for(const {from,to} of d.takeover) if(available(from) && available(to))
      add({rule:d.id,branch:'takeover',from,to},label(d.door)+' · '+source[from]+' → '+source[to]+'接管',d.door);
    if(!d.sensor) continue;
    for(const key of ['manual','inside','outside'] as const) {
      if(!available(key)) continue;
      const policy=d[key];
      if(!policy.close) continue;
      const keys=new Set([...d.holds,...policy.close.requires.map(r=>r.id)]);
      const holds:Hold[]=[...keys].map(id=>({kind:'switch',id}));
      if(d.sensor.before || d.sensor.during) holds.push({kind:'sensor'});
      const reason=(r:Hold)=>r.kind==='sensor'?'防夹':label(r.id);
      for(const first of holds) for(const last of holds) if(first!==last)
        add({rule:d.id,branch:'holds',first,last},label(d.door)+' · 先解除'+reason(first)+'，后解除'+reason(last),d.door);
    }
  }
  // Two steady demands that can only be released by the exact same
  // door transition are statically inseparable. Timed release, an explicit
  // rule, or separate transitions require a real concurrent trial.
  const bindings=new Map<string,Map<string,string>>();
  for(const {group:g,lights} of concurrentBindings(p,policies)) {
    const group=(g.whenOpenMs!==null && g.clear.length>0) || releases.has(g.id)?
      'dynamic:'+g.id:g.at+':'+[...g.clear].sort().join(',');
    for(const l of lights) {
      const owners=bindings.get(l.channel)??new Map<string,string>();
      owners.set(g.id,l.ms?'timed:'+g.id:group);
      bindings.set(l.channel,owners);
    }
  }
  for(const c of p.devices.channels) if(new Set(bindings.get(c.id)?.values()).size>1)
    add({rule:c.id,branch:'shared'},lamp[c.icon]+' · 并发请求只清除一项',c.id);
  for(const {id,value} of p.rules.retention) {
    // Immediate door requests end in the accepting transaction. Their
    // active entry is only a dependency of the surviving feedback policy.
    if(value.kind==='active' && !policies.active.has(value.id)) continue;
    if(value.kind==='feedback' && !policies.groups.has(value.id)) continue;
    // Memory alone cannot queue a request with no missing permission.
    if(value.kind==='waiting' && !policies.waiting.has(value.id)) continue;
    add({rule:id,branch:'power'},label(value.id)+' · '+power[value.kind]+'断电保持与恢复',id);
  }
  return [...list.values()];
}
