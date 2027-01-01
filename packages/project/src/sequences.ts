import { checkFlow, type DemoFlow, type DemoStep, type Simulation, type Words } from '@cv/core';
import { draftSequence, type StudioProject } from './engineering';
import { sequenceTargets } from './exchange';
import { storeWords } from './wording-contract';
import { trackSequenceWords } from './wording';
import { reconcile } from './impact';
import { newKey, reindexLinks } from './order-records';

export function newSequence(p: StudioProject): DemoFlow {
  return { id:newKey('flow'), name:{zh:'新流程',en:'New flow'}, initial:structuredClone(p.order.initial),
    intervalMs:1000, related:[], steps:[] };
}

export function recordedSequence(base:DemoFlow, capture:ReturnType<Simulation['trace']>): DemoFlow {
  const steps = capture.commands.map(({at,action},i):DemoStep=>{
    const ms=at-(capture.commands[i-1]?.at ?? 0);
    if (ms>3600000) throw Error('录制间隔超出 1 小时，请重新录制');
    return {id:newKey('step'),command:structuredClone(action),timing:{kind:'delay',ms},
      name:{zh:'操作 '+(i+1),en:'Action '+(i+1)},checks:[]};
  });
  return {...structuredClone(base),steps};
}

export function copyStep(source: DemoStep): DemoStep {
  const step = structuredClone(source);
  step.id = newKey('step');
  for (const check of step.checks) check.id = newKey('check');
  return step;
}

export function copySequence(source: DemoFlow): DemoFlow {
  const flow = structuredClone(source);
  flow.id = newKey('flow');
  flow.name = { zh:source.name.zh.slice(0,505)+' · 副本', en:source.name.en.slice(0,505)+' · Copy' };
  flow.steps = source.steps.map(copyStep);
  const keys = new Map(source.steps.map((s,i)=>[s.id,flow.steps[i]!.id]));
  for (const step of flow.steps) for (const {expect} of step.checks) {
    if (expect.kind === 'duration' && expect.fromStep)
      expect.fromStep = keys.get(expect.fromStep) ?? expect.fromStep;
  }
  return flow;
}

export function moveStep(flow:DemoFlow, from:number, to:number) {
  if (!flow.steps[from] || !flow.steps[to]) throw Error('步骤已变更，请重新选择');
  const steps = [...flow.steps];
  steps.splice(to,0,...steps.splice(from,1));
  return {...flow,steps};
}

function names(flow?:DemoFlow) {
  const result = new Map<string, Words>();
  if (flow) {
    result.set(flow.id,flow.name);
    for (const step of flow.steps) {
      result.set(step.id,step.name);
      for (const check of step.checks) result.set(check.id,check.name);
    }
  }
  return result;
}

// Stable identities own review records, independent of the row number.
// Keep the other translation and every unrelated engineering case intact.
export function reconcileSequence(p:StudioProject, q:StudioProject, before?:DemoFlow, next?:DemoFlow, internal=false) {
  const old = names(before), current = names(next);
  const changed = new Set(q.studio.recheck);
  if (next) changed.add(next.id);
  if (before && next) {
    reindexLinks(q,before.id,'/related',before.related,next.related);
    for (const field of ['on','open','obstructed'] as const)
      reindexLinks(q,before.id,'/initial/'+field,before.initial[field],next.initial[field]);
    reindexLinks(q,before.id,'/steps',before.steps.map(s=>s.id),next.steps.map(s=>s.id));
    const after = new Map(next.steps.map(s=>[s.id,s]));
    for (const step of before.steps) {
      const row = after.get(step.id);
      if (row) reindexLinks(q,step.id,'/checks',step.checks.map(c=>c.id),row.checks.map(c=>c.id));
    }
  }
  for (const key of old.keys()) if (!current.has(key)) changed.delete(key);
  q.translations.entries = q.translations.entries.filter(t=>{
    const previous = old.get(t.owner);
    if (!previous) return true;
    const words = current.get(t.owner);
    if (!words) { changed.delete(t.id); return false; }
    if (words.zh !== previous.zh || words.en !== previous.en) {
      if (t.override) throw Error('已有人工覆盖，请在双语校对中更改名称');
      t.reviewed = {...words};
    }
    return true;
  });
  if(!internal) trackSequenceWords(q,old,current);
  q.studio.recheck = [...changed];
  return reconcile(p,q,[],'步骤已修改，请核对关联');
}

// Copy project-owned text by value. A new command or check identity
// must never inherit the approval for its source.
function copyDrafts(p:StudioProject,q:StudioProject,flow:DemoFlow,from:DemoFlow|DemoStep) {
  if (!p.studio.wording?.length) return;
  const ids=new Map<string,string>();
  function step(a:DemoStep,b:DemoStep) {
    ids.set(a.id,b.id);
    a.checks.forEach((c,i)=>ids.set(c.id,b.checks[i]!.id));
  }
  if ('steps' in from) {
    ids.set(from.id,flow.id);
    from.steps.forEach((s,i)=>step(s,flow.steps[i]!));
  } else {
    const i=flow.steps.findIndex(s=>s.id===from.id);
    if(i<0 || !flow.steps[i+1]) throw Error('找不到要复制的步骤');
    step(from,flow.steps[i+1]!);
  }
  for(const r of p.studio.wording) {
    const owner=ids.get(r.owner);
    if(owner) storeWords(q,{...structuredClone(r),owner,basis:null});
  }
}

export function editSequence(p:StudioProject, value:DemoFlow, copiedFrom?:DemoFlow|DemoStep) {
  const parsed = draftSequence.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    throw Error('核对名称、目标和时间范围（整数毫秒） · '+issue.path.join('.'));
  }
  const flow = parsed.data;
  if (new Set(flow.related).size !== flow.related.length) throw Error('关联场景重复');
  const earlier = new Set<string>();
  for (const s of flow.steps) {
    if (s.timing.kind === 'wait' && s.timing.stableMs > s.timing.limitMs) throw Error('等待上限小于持续时间');
    for (const {expect:e} of s.checks) {
      if (e.kind === 'duration' && e.fromStep && !earlier.has(e.fromStep))
        throw Error('时长起点必须是更早的操作，请先修改关联预期');
      if (e.kind === 'duration' && e.within + e.tolerance < e.ms) throw Error('观察时长不足，请核对时长和容差');
      if (!s.command && e.kind!=='state' && !(e.kind==='duration' && e.fromStep))
        throw Error('此预期需要操作，请先添加操作或指定起点');
    }
    if (s.command) earlier.add(s.id);
  }
  // Validate references without running any observation or inferring its value.
  checkFlow(sequenceTargets(p),flow);
  const q=structuredClone(p);
  const i=q.scenarios.flows.findIndex(f=>f.id===flow.id);
  if (i<0) {
    q.scenarios.flows.push(flow);
    q.scenarios.selected.push(flow.id);
  } else q.scenarios.flows[i]=flow;
  if(copiedFrom) copyDrafts(p,q,flow,copiedFrom);
  return reconcileSequence(p,q,p.scenarios.flows[i],flow);
}

export function removeSequence(p:StudioProject,id:string) {
  const before=p.scenarios.flows.find(f=>f.id===id);
  if (!before) throw Error('流程已变更');
  const q=structuredClone(p);
  q.scenarios.flows=q.scenarios.flows.filter(f=>f.id!==id);
  if(q.verification.records) q.verification.records=q.verification.records.filter(r=>r.owner!==id);
  q.scenarios.selected=q.scenarios.selected.filter(key=>key!==id);
  reindexLinks(q,q.scenarios.id,'/selected',p.scenarios.selected,q.scenarios.selected);
  reindexLinks(q,q.scenarios.id,'/flows',p.scenarios.flows.map(f=>f.id),q.scenarios.flows.map(f=>f.id));
  return reconcileSequence(p,q,before);
}
