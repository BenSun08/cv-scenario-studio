import { Simulation, type Customer, type DemoFlow } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import { withVerification } from './cases';
import { digest } from './container';
import { encodedSize, ProjectSizeError } from './engineering-zip';
import { checkEngineering, saveRevision, type StudioProject } from './engineering';
import { batchPrograms } from './exchange';
import { checkVehicle } from './orders';
import { targetKey, validationTargets, type ValidationTarget } from './targets';
import { goalOf, recordSchema, type BranchGoal, type RunRecord } from './verification-contract';
import { fact, observeBranch } from './witness';

export const verifier='studio-verify-1';
export type VerificationStatus='pass'|'difference'|'timeout'|'missed'|'stale'|'blocked'|'untested';
export type ValidationItem={
  owner:string;flow:DemoFlow;status:VerificationStatus;target:string|null;
  record:RunRecord|undefined;error:string;
};
export type TargetResult=ValidationTarget & {cases:string[];status:VerificationStatus|'missing'};
export type ValidationReport={
  project:StudioProject;flows:ValidationItem[];cases:ValidationItem[];targets:TargetResult[];covered:boolean;error:string;
};

function canonical(value:unknown) {
  return JSON.stringify(value,(_,v:unknown)=>v && typeof v==='object' && !Array.isArray(v)
    ?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a<b?-1:a>b?1:0)):v);
}
const hash=(value:unknown)=>digest(new TextEncoder().encode(canonical(value)));

function inputs(p:StudioProject,issues:Map<string,string>) {
  const shared=checkEngineering(p).filter(reason=>{
    const at=/^(scenarios\.json#\/flows|verification\.json#\/cases)\/(\d+)(?:\/| )/.exec(reason);
    if(!at) return true;
    const rows=at[1]!.startsWith('scenarios')?p.scenarios.flows:p.verification.cases;
    const owner=rows[Number(at[2])]!.id;
    issues.set(owner,reason);
    return false;
  });
  checkVehicle(p,shared);
  return batchPrograms(p,issues);
}

function execute(p:StudioProject,order:Customer,flow:DemoFlow,goal:BranchGoal|undefined) {
  const branch=goal && observeBranch(p,goal,flow);
  const run=new DemoRun(order,flow,'batch',branch?.probe);
  run.advance(Number.MAX_SAFE_INTEGER);
  if(run.status!=='done'||run.summary.pending || run.rows.length!==flow.steps.length)
    throw Error('未完成全部观察');
  const events=run.engine.events;
  const witness=branch?.read(events)??[];
  const related=new Set(witness.map(e=>e.id));
  for(const row of run.rows) {
    if(row.command) related.add(row.start+1);
    for(const c of row.checks) for(const n of c.evidence) related.add(n);
  }
  return {elapsed:run.now,rows:[...run.rows],witness:witness.map(fact),
    events:events.filter(e=>e.kind==='rule'||related.has(e.id)).map(fact)};
}

function status(r:RunRecord):VerificationStatus {
  if(r.rows.some(row=>row.result==='timeout'||row.result==='uncovered')) return 'timeout';
  if(r.target && !r.witness.length) return 'missed';
  if(r.rows.some(row=>row.result!=='pass')) return 'difference';
  return 'pass';
}

function groupTargets(targets:ValidationTarget[],cases:ValidationItem[]):TargetResult[] {
  const groups=new Map<string,ValidationItem[]>();
  for(const c of cases) {
    if(!c.target) continue;
    const list=groups.get(c.target)??[];
    list.push(c);
    groups.set(c.target,list);
  }
  return targets.map(t=>{
    const linked=groups.get(t.key)??[];
    const status=linked.find(c=>c.status!=='pass')?.status??linked[0]?.status??'missing';
    return {...t,status,cases:linked.map(c=>c.owner)};
  });
}

// Without a selection this is a read-only inspection. Archived assertions
// cannot establish a pass by themselves. Recompute them on current inputs,
// and keep the original observations visible if they no longer agree.
export async function validateProject(p:StudioProject,selection?:'all'|string[]):Promise<ValidationReport> {
  const targets=validationTargets(p);
  const known=new Set(targets.map(t=>t.key));
  const blocked=new Map<string,string>();
  const saved=new Map(p.verification.records?.map(r=>[r.owner,r]));
  let prepared:ReturnType<typeof inputs>;
  let order:Customer;
  try {
    prepared=inputs(p,blocked);
    order=new Simulation(prepared.customer).order;
  } catch(e) {
    // A pending shared source or incompatible configuration invalidates
    // every application of this vehicle. Preserve the last observations.
    const error=String(e).slice(0,320);
    const row=(owner:string,flow:DemoFlow,target:string|null):ValidationItem=>({
      owner,flow,target,record:saved.get(owner),status:saved.has(owner)?'stale':'blocked',error,
    });
    const flows=p.scenarios.flows.map(f=>row(f.id,f,null));
    const cases=p.verification.cases.map(c=>row(c.id,c.sequence,targetKey(goalOf(c))));
    return {project:p,error,flows,cases,targets:groupTargets(targets,cases),covered:false};
  }
  const {vehicle,programs,captions}=prepared;
  const vehicleHash=await hash({vehicle,resources:p.assets.references,
    rules:p.studio.ruleInfo?.map(r=>[r.owner,r.revision])??[]});
  const caseMap=new Map(p.verification.cases.map(c=>[c.id,c]));
  const publicFlows=new Set(p.scenarios.selected);
  const selected=new Set(selection==='all'?programs.map(r=>r.owner):selection);
  const at=new Date().toISOString();
  const flows:ValidationItem[]=[],cases:ValidationItem[]=[];
  for(const {owner,flow} of programs) {
    const c=caseMap.get(owner);
    const goal=c && goalOf(c);
    const target=goal?targetKey(goal):null;
    const old=saved.get(owner);
    const item:ValidationItem={owner,flow,target,status:'untested',record:old,error:''};
    (c?cases:flows).push(item);
    const run=selected.has(owner);
    selected.delete(owner);
    const issue=blocked.get(owner) || target && !known.has(target) && '目标分支已失效';
    if(issue) {
      item.status=old?'stale':'blocked';
      item.error=issue;
      continue;
    }
    if (!run && !old) continue;
    try {
      const program=await hash({owner,flow,target,words:captions.get(owner),
        ...(goal?{casebook:p.verification.version,selection:p.scenarios.selected}:{selected:publicFlows.has(owner)})});
      if(!run && old && (old.engine!==order.engine || old.verifier!==verifier ||
          old.vehicle!==vehicleHash || old.program!==program || old.target!==target)) {
        item.status='stale';
        item.error='车辆、规则、选择、程序或预期已变更，需从头复验';
        continue;
      }
      const result=execute(p,order,flow,goal);
      if(run) {
        const record:RunRecord={owner,snapshot:p.manifest.snapshot,at,engine:order.engine,verifier,
          vehicle:vehicleHash,program,target,sequence:flow,...result};
        item.record=recordSchema.parse(record);
        saved.set(owner,item.record);
      } else if(old) {
        const {sequence,elapsed,rows,events,witness}=old;
        if(canonical({sequence,elapsed,rows,events,witness})!==canonical({sequence:flow,...result})) {
          item.status='stale';
          item.error='归档结果与当前重放不一致';
          continue;
        }
      }
      item.status=status(item.record!);
    } catch(e) {
      item.status=old?'stale':'blocked';
      item.error=String(e).slice(0,320);
    }
  }
  if (selected.size) throw Error('验证目标已变更');
  const results=groupTargets(targets,cases);
  const project=selection?{...p,manifest:{...p.manifest,required:[...p.manifest.required]},
    verification:{...p.verification,records:[...saved.values()]}}:p;
  if(selection) {
    withVerification(project);
    try {
      encodedSize(saveRevision(project,'save-'+crypto.randomUUID(),at));
    } catch(e) {
      if(!(e instanceof ProjectSizeError)) throw e;
      // Results remain inspectable for this view only. Never strand the
      // editable order, its undo history or the recovery writer over budget.
      return {project:p,flows,cases,targets:results,covered:false,
        error:'验证记录超出工程容量。本次结果仅在当前页面可见，未写入工程。请缩减数据后复验。'};
    }
  }
  return {project,error:'',flows,cases,targets:results,covered:results.every(t=>t.status==='pass') &&
    cases.every(c=>c.status==='pass')};
}

// The engineer can identify the same failure by ordinal in the same order.
// Only current, recomputed outcomes, clock values and closed vocabularies
// are included. No identifiers, text, names, paths or raw diagnostic strings.
export function validationNotes(report:ValidationReport) {
  const item=(r:ValidationItem,i:number)=>{
    const current=r.status!=='stale' && r.status!=='blocked' && r.status!=='untested';
    const rows=current?r.record?.rows??[]:[];
    const steps=rows.flatMap((row,n)=>row.result==='pass'?[]:[{
      step:n+1,at:row.at,result:row.result,operation:row.command!==null,
      failures:row.checks.flatMap((c,j)=>c.reason==='matched'?[]:[{check:j+1,reason:c.reason,at:c.at}]),
    }]);
    return {number:i+1,status:r.status,observed:rows.length,steps};
  };
  return {format:'m6-diagnostic-1',verifier,targets:report.targets.length,
    missing:report.targets.filter(t=>t.status!=='pass').length,
    flows:report.flows.map(item),cases:report.cases.map(item)};
}
