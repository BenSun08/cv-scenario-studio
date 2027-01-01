import { checkFlow, type DemoFlow } from '@cv/core';
import type { StudioProject } from './engineering';
import { sequenceTargets } from './exchange';
import { newKey } from './order-records';
import { copySequence, newSequence, reconcileSequence } from './sequences';
import { targetKey, validationTargets } from './targets';
import { caseSchema, goalOf, verificationCapability, type BranchGoal, type CheckCase } from './verification-contract';

export function makeCase(p:StudioProject,goal:BranchGoal,actions?:DemoFlow):CheckCase {
  const sequence=actions?copySequence(actions):newSequence(p);
  sequence.name={zh:'独立用例 '+(p.verification.cases.length+1),en:'Independent check '+(p.verification.cases.length+1)};
  // Reusing a command program does not supply the engineer's expectations.
  for(const step of sequence.steps) step.checks=[];
  return {...structuredClone(goal),id:newKey('case'),sequence};
}

export function copyCase(c:CheckCase):CheckCase {
  return {...structuredClone(c),id:newKey('case'),sequence:copySequence(c.sequence)};
}

export function withVerification(p:StudioProject) {
  if(!p.manifest.required.includes(verificationCapability)) p.manifest.required.push(verificationCapability);
}

export function editCase(p:StudioProject,value:CheckCase) {
  const parsed=caseSchema.safeParse(value);
  if(!parsed.success) throw Error('请核对用例名称、目标与步骤 · '+parsed.error.issues[0]!.path.join('.'));
  const next=parsed.data;
  if(!validationTargets(p).some(t=>t.key===targetKey(goalOf(next)))) throw Error('目标分支已变更，请重新选择');
  if(new Set(next.sequence.related).size!==next.sequence.related.length) throw Error('关联场景重复');
  checkFlow(sequenceTargets(p),next.sequence);
  const q=structuredClone(p);
  withVerification(q);
  const i=p.verification.cases.findIndex(c=>c.id===next.id);
  if(i<0) q.verification.cases.push(next);
  else q.verification.cases[i]=next;
  return reconcileSequence(p,q,p.verification.cases[i]?.sequence,next.sequence,true);
}

export function removeCase(p:StudioProject,id:string) {
  const before=p.verification.cases.find(c=>c.id===id);
  if(!before) throw Error('独立用例已变更');
  const q=structuredClone(p);
  q.verification.cases=q.verification.cases.filter(c=>c.id!==id);
  if(q.verification.records) q.verification.records=q.verification.records.filter(r=>r.owner!==id);
  return reconcileSequence(p,q,before.sequence,undefined,true);
}
