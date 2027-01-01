import { switchReason } from '@cv/core';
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
  for(const [i,r] of p.rules.logic.entries()) {
    const meta=info.get(r.id);
    const title=meta?.title??'规则 '+(i+1);
    const branch=(b:'hit'|'miss'|'unchanged',text:string)=>
      add({rule:r.id,branch:b},title+' · '+text,r.id,meta?.revision??1);
    branch('hit','命中');
    branch('miss',r.miss.length?'未命中':'未命中时不动作');
    if (r.mode==='enter') branch('unchanged','保持满足，不重复触发');
  }
  for(const d of p.rules.policies) {
    for(const {from,to} of d.takeover)
      add({rule:d.id,branch:'takeover',from,to},label(d.door)+' · '+source[from]+' → '+source[to]+'接管',d.door);
    if(!d.sensor) continue;
    for(const policy of [d.manual,d.inside,d.outside]) {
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
  const releases=new Set(p.rules.logic.flatMap(r=>[...r.hit,...r.miss])
    .filter(a=>a.kind==='release').map(a=>a.id));
  const bindings=new Map<string,Map<string,string>>();
  for(const g of p.rules.groups) {
    const group=g.operate || g.whenOpenMs!==null || releases.has(g.id)?
      'dynamic:'+g.id:g.at+':'+[...g.clear].sort().join(',');
    for(const l of g.lights) {
      const owners=bindings.get(l.channel)??new Map<string,string>();
      owners.set(g.id,l.residual?'residual:'+g.id:group);
      bindings.set(l.channel,owners);
    }
  }
  for(const c of p.devices.channels) if(new Set(bindings.get(c.id)?.values()).size>1)
    add({rule:c.id,branch:'shared'},lamp[c.icon]+' · 并发请求只清除一项',c.id);
  for(const {id,value} of p.rules.retention)
    add({rule:id,branch:'power'},label(value.id)+' · '+power[value.kind]+'断电保持与恢复',id);
  return [...list.values()];
}
