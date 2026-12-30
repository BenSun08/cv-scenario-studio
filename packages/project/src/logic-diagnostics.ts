import { eventPolicies, priorityIssues, type EventPolicies, type VehicleRule } from '@cv/core';
import { branchPairs, decisionTable } from './decision-table';
import type { StudioProject } from './engineering';

export type RuleIssue = {code:'MISSING_BRANCH'|'CONTRADICTION'|'CONFLICT'|'OVERLAP'|'PRIORITY'|'PARALLEL'|
  'CYCLE'|'PARTIAL'|'DYNAMIC';blocking:boolean;rules:string[];detail:string};
type Report = (code:RuleIssue['code'],rules:string[],detail:string,blocking?:boolean)=>void;
const choices = ['hit','miss'] as const;

// Completed transitions on different doors can also form a loop. Only
// prove linear, unconditional chains. A repeated open on an already open
// door is idempotent, so every door must alternate in the closed cycle.
type Edge = {to:string;rule:string};
function checkChains(edges:Map<string,Edge[]>,report:Report) {
  const visited = new Set<string>();
  for (const first of edges.keys()) {
    const path = new Map<string,string>();
    let key = first;
    while (!visited.has(key)) {
      const links = edges.get(key);
      if (!links || links.length!==1) break;
      visited.add(key);
      path.set(key,links[0]!.rule);
      key=links[0]!.to;
    }
    if (!path.has(key)) continue;
    const cycle = [...path.keys()].slice([...path.keys()].indexOf(key));
    if (cycle.length<4 || !cycle.every(node=>
      cycle.includes(node.slice(0,-1)+(node.endsWith('+')?'-':'+')))) continue;
    report('CYCLE',cycle.map(node=>path.get(node)!),'跨门动作构成无界循环',true);
  }
}

// Detect a pair of automatic, opposing transitions on one door. A condition
// involving other mutable inputs is a replay target, never a proof by itself.
function checkCycles(p:StudioProject,report:Report) {
  const chains = new Map<string,Edge[]>();
  // drive() checks manual permits for rule openings. A required switch
  // could hold this or another door open. Such loops need a live replay.
  const guarded = new Set(p.rules.policies.filter(d=>d.manual.requires.length).map(d=>d.door));
  const operations = new Map(p.rules.groups.map(g=>[g.id,g.operate]));
  const edges = new Map<string,{id:string;opening:boolean;certain:boolean}[]>();
  // A syntactically unconditional transition is not a guaranteed edge
  // when a higher-priority intent can supersede it on the same event.
  const priorities=new Map<string,number>();
  const requests=new Set<string>();
  const reversals=new Set<string>();
  const slot=(trigger:string,from:string,id:string)=>trigger+'/'+from+'/'+id;
  for (const r of p.rules.logic) for (const from of r.scope) for (const a of [...r.hit,...r.miss]) {
    const key=slot(r.trigger,from,a.id);
    priorities.set(key,Math.max(priorities.get(key)??-1,r.priority));
    // Requests win under their group ID, separately from direct door
    // intents. They may reverse a closing on the same event or on the
    // subsequent motion edge, before a closed event can ever arrive.
    const request=a.kind==='request'?operations.get(a.id):undefined;
    if (request) requests.add(slot(r.trigger,from,request.door));
    if (r.trigger==='closing' && (request?.door===from || (a.kind==='open' && a.id===from)))
      reversals.add('close/'+from);
    if (r.trigger==='opening' && a.kind==='close' && a.id===from) reversals.add('open/'+from);
  }
  for (const r of p.rules.logic) {
    if (!['opening','opened','closing','closed'].includes(r.trigger)) continue;
    const opening = r.trigger.startsWith('open');
    const table = decisionTable(r);
    for (const key of choices) {
      const reachable = table.rows.some(row=>row.branch===key);
      if (!reachable && !table.unchecked) continue;
      for (const a of r[key]) {
        const op = a.kind==='request' ? operations.get(a.id) : null;
        const target = op?.door ?? a.id;
        if (!op && a.kind!=='open' && a.kind!=='close') continue;
        const automatic = !op && !(a.kind==='open' && guarded.has(target)) && r.mode==='match' &&
          !table.unchecked && table.rows.every(row=>row.branch===key);
        const certain = (from:string) => automatic && priorities.get(slot(r.trigger,from,a.id))===r.priority &&
          !(a.kind==='close' && requests.has(slot(r.trigger,from,target))) &&
          !((r.trigger==='opened' || r.trigger==='closed') && reversals.has(a.kind+'/'+target));
        for (const from of r.scope) if (from!==target) {
          report('DYNAMIC',[r.id],'跨门触发，请动态检查连续开关与回路');
          if (certain(from) && (r.trigger==='opened' || r.trigger==='closed')) {
            const node = from+(opening?'+':'-');
            const list=chains.get(node) ?? [];
            list.push({to:target+(a.kind==='open'?'+':'-'),rule:r.id});
            chains.set(node,list);
          }
        }
        if (!r.scope.includes(target) || opening === (a.kind==='open' || !!op)) continue;
        const list = edges.get(target) ?? [];
        list.push({id:r.id,opening,certain:certain(target)});
        edges.set(target,list);
      }
    }
  }
  checkChains(chains,report);
  for (const [door,list] of edges) {
    const first = (opening:boolean) => list.find(e=>e.opening===opening && e.certain) ?? list.find(e=>e.opening===opening);
    const open = first(true),close = first(false);
    if (!open || !close) continue;
    const certain = open.certain && close.certain;
    report(certain?'CYCLE':'DYNAMIC',[open.id,close.id],door+(certain?' 的开关动作构成无界循环':' 存在条件回路，请动态验证'),certain);
  }
}

function correlate(a:VehicleRule,b:VehicleRule,report:Report,policies:EventPolicies) {
  const {pairs,partial} = branchPairs(a,b,policies);
  const ids = [a.id,b.id];
  if (partial) report('PARTIAL',ids,'组合状态未穷举，互斥性待验证');
  for (const left of choices) for (const right of choices) {
    if (!a[left].length || !b[right].length || !pairs.has(left+'/'+right)) continue;
    const writes = new Map(a[left].map(x=>[x.id,x.kind]));
    const label = (left==='hit'?'命中':'未命中')+' / '+(right==='hit'?'命中':'未命中');
    for (const action of b[right]) {
      const op = writes.get(action.id);
      if (!op) {report('PARALLEL',ids,label+' · 不同目标可并行');continue;}
      if (op===action.kind) report('OVERLAP',ids,label+' · 相同意图重叠，执行一次');
      if (a.priority!==b.priority) report('PRIORITY',ids,label+' · 两者中优先级 '+Math.max(a.priority,b.priority)+' 胜出，最终按同一目标全部生效意图判断');
    }
  }
}

// Index by actual event and subject. Cap pair expansion independently of
// the table bound. The runtime still resolves every live proposal.
export function diagnoseRules(p:StudioProject,focus?:string,previous?:VehicleRule) {
  const findings:RuleIssue[] = [];
  const info = new Map(p.studio.ruleInfo?.map(r=>[r.owner,r]));
  const policies=eventPolicies(p.rules.groups,p.rules.retention.map(r=>r.value),
    p.rules.policies.map(d=>({id:d.door,inside:d.inside,outside:d.outside})));
  const prior = new Map<string,VehicleRule[]>();
  const selected = focus ? p.rules.logic.find(r=>r.id===focus) : undefined;
  const reported = new Set<string>();
  let remaining = 12000;
  const report:Report = (code,rules,detail,blocking=false)=>{
    const key = code+'/'+rules.join('/')+'/'+detail;
    if (reported.has(key)) return;
    reported.add(key);findings.push({code,rules,detail,blocking});
  };
  for (const r of p.rules.logic) {
    if (focus && selected!==r) continue;
    const table = decisionTable(r);
    if (!r.miss.length && !info.get(r.id)?.noop) report('MISSING_BRANCH',[r.id],'未命中未配置，请选择无动作或指定处理');
    if (table.unchecked) report('PARTIAL',[r.id],'条件未穷举，余下状态须动态核对');
    else if (table.rows.every(row=>row.branch==='miss')) report('CONTRADICTION',[r.id],'条件矛盾，无法命中',true);
    if (r.mode==='enter') report('DYNAMIC',[r.id],'需通过相邻事件区分刚进入与仍满足');
    for (const key of choices) {
      const seen = new Map<string,string>();
      for (const a of r[key]) {
        if (seen.has(a.id) && seen.get(a.id)!==a.kind) report('CONFLICT',[r.id],'同分支包含互斥动作 · '+a.id,true);
        seen.set(a.id,a.kind);
      }
    }
    if (selected) {
      const scope = new Set(r.scope);
      for (const other of p.rules.logic) if (other!==r && other.trigger===r.trigger && other.scope.some(id=>scope.has(id)))
        correlate(other,r,report,policies);
      continue;
    }
    const checked = new Set<string>();
    for (const id of r.scope) {
      const key = r.trigger+'/'+id;
      const peers = prior.get(key) ?? [];
      for (const other of peers) {
        if (remaining<=0) {report('PARTIAL',[],'同一事件的规则组合过多，未检查其余组合');break;}
        if (checked.has(other.id)) continue;
        checked.add(other.id);
        correlate(other,r,report,policies); remaining--;
      }
      peers.push(r);
      prior.set(key,peers);
    }
  }
  for (const issue of priorityIssues(p.rules.logic,previous??focus,false,policies)) {
    if (issue.partial) report('PARTIAL',issue.rules,issue.target+' 的优先级组合未穷举，请动态核对');
    else report('CONFLICT',issue.rules,'同优先级互斥动作并列最高，指向 '+issue.target,true);
  }
  checkCycles(p,report);
  return findings.sort((a,b)=>Number(b.blocking)-Number(a.blocking));
}
