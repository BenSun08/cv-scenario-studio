import { byId, type StateTest, type VehicleRule } from '@cv/core';
import { invalidate } from './authoring';
import type { StudioProject } from './engineering';
import { impactOf, reconcile } from './impact';
import { diagnoseRules } from './logic-diagnostics';
import { newKey, reindexLinks } from './order-records';
import { deviceRecord } from './orders';
import { revisitRepresentatives } from './representatives';
import { presetFields, ruleCapability, ruleFields, visitTests, type RuleInfo, type RulePreset, type RuleSettings } from './rule-contract';

type Kind = StateTest['kind'] | VehicleRule['trigger'] | 'group';
export function ruleTargets(p:StudioProject,kind:Kind):string[] {
  const installed = (d:{id:string})=>deviceRecord(p,d.id)?.status==='present';
  switch(kind) {
    case 'press':return p.devices.buttons.filter(installed).map(d=>d.id);
    case 'switch':return p.devices.switches.filter(installed).map(d=>d.id);
    case 'light':return p.devices.channels.filter(installed).map(d=>d.id);
    case 'power':return ['vehicle'];
    case 'request':case 'group':case 'waiting':return p.rules.groups.map(g=>g.id);
    case 'sensor':return p.rules.policies.filter(r=>r.sensor && p.devices.sensors.some(d=>d.id===r.sensorId &&
      d.door===r.door && installed(d))).map(r=>r.door);
    default:return p.vehicle.doors.map(d=>d.id);
  }
}

function validateTargets(p:StudioProject,r:VehicleRule) {
  const sets = new Map<Kind,Set<string>>();
  function assertTarget(kind:Kind,key:string) {
    if (!sets.has(kind)) sets.set(kind,new Set(ruleTargets(p,kind)));
    if (!sets.get(kind)!.has(key)) throw Error('缺少实装对象或能力不符 · '+key);
  }
  if (r.scope.length!==new Set(r.scope).size) throw Error('触发范围重复');
  for (const key of r.scope) assertTarget(r.trigger,key);
  visitTests(r.when,t=>{if ('id' in t) assertTarget(t.kind,t.id);});
  for (const branch of [r.hit,r.miss]) {
    const used = new Set<string>();
    for (const op of branch) {
      assertTarget(op.kind==='open' || op.kind==='close'?'door':'group',op.id);
      const k = op.kind+'/'+op.id;
      if (used.has(k)) throw Error('分支中有重复意图');
      used.add(k);
    }
  }
}

export function ruleSettings(p:StudioProject,id:string):RuleSettings {
  const index = p.rules.logic.findIndex(r=>r.id===id);
  const {trigger,scope,when,mode,hit,miss,priority} = byId(p.rules.logic,id);
  const info = p.studio.ruleInfo?.find(row=>row.owner===id);
  return ruleFields.parse({trigger,scope,when,mode,hit,miss,priority,
    title:info?.title ?? '规则 '+(index+1),noop:info?.noop ?? false});
}

export function presetRule(raw:RulePreset):RuleSettings {
  const {title,code,trigger,target,permission} = presetFields.parse(raw);
  const base = {title,priority:10,mode:'match',scope:[trigger],noop:false,
    hit:[{kind:'request',id:target}]} as const;
  if (code==='assist') return ruleFields.parse({...base,trigger:'switch',when:{kind:'switch',id:trigger,on:true},
    miss:[{kind:'release',id:target}]});
  return ruleFields.parse({...base,trigger:'press',when:permission ? {kind:'switch',id:permission,on:true}:{kind:'power',on:true},
    miss:code==='permission'?[{kind:'reject',id:target}]:[],noop:code==='signal'});
}

// A changed winner can reveal a conflict or a cycle between other rules.
// Keep unrelated existing findings out of the editor for an imported order.
function editIssues(p:StudioProject,draft:StudioProject,key:string) {
  const previous=p.rules.logic.find(r=>r.id===key);
  const findings=diagnoseRules(draft,key,previous);
  const signature=(i:typeof findings[number])=>JSON.stringify([i.code,i.rules,i.detail]);
  let existing:Set<string>|undefined;
  return findings.filter(i=>{
    if (!i.rules.length || i.rules.includes(key) || i.code==='PARTIAL') return true;
    if (!i.blocking || !previous) return false;
    existing??=new Set(diagnoseRules(p,key).filter(issue=>issue.blocking).map(signature));
    return !existing.has(signature(i));
  });
}

export function ruleCandidate(p:StudioProject,raw:RuleSettings,key:string) {
  const {title,noop,...data} = ruleFields.parse(raw);
  const rule:VehicleRule = {id:key,...data};
  validateTargets(p,rule);
  if (noop && rule.miss.length) throw Error('无动作与未命中处理不能同时启用');
  const previous = p.studio.ruleInfo?.find(i=>i.owner===key);
  const info:RuleInfo = {...previous,owner:key,title,noop,revision:(previous?.revision??0)+1};
  const rules = p.rules.logic.filter(r=>r.id!==key);
  const logic = rules.length===p.rules.logic.length ? [...rules,rule] : p.rules.logic.map(r=>r.id===key?rule:r);
  const ruleInfo = [...p.studio.ruleInfo?.filter(i=>i.owner!==key)??[],info];
  const draft = {...p,rules:{...p.rules,logic},studio:{...p.studio,ruleInfo}};
  const issues = editIssues(p,draft,key);
  return {rule,info,issues};
}

function applyRule(p:StudioProject,raw:RuleSettings,existing?:string,preset?:RulePreset) {
  const id = existing ?? newKey('rule');
  const prior = existing && byId(p.rules.logic,existing);
  const {rule,info,issues} = ruleCandidate(p,raw,id);
  const blocked = issues.find(i=>i.blocking || i.code==='MISSING_BRANCH');
  if (blocked) throw Error(blocked.detail);
  if (prior && JSON.stringify(ruleSettings(p,id))===JSON.stringify(ruleFields.parse(raw))) return {id,project:p};
  const q = structuredClone(p);
  if (!q.manifest.required.includes(ruleCapability)) q.manifest.required.push(ruleCapability);
  if (preset) info.preset = {code:preset.code,version:'1',required:[ruleCapability,'rule-branches','request-bindings'],
    values:structuredClone(rule)};
  q.studio.ruleInfo = [...(q.studio.ruleInfo ?? []).filter(i=>i.owner!==id),structuredClone(info)];
  if (prior) {
    reindexLinks(q,id,'/scope',prior.scope,rule.scope);
    for (const branch of ['hit','miss'] as const) {
      const keys = (r:VehicleRule) => r[branch].map(a=>a.id);
      reindexLinks(q,id,'/'+branch,keys(prior),keys(rule));
    }
    q.rules.logic[q.rules.logic.findIndex(r=>r.id===id)] = rule;
  } else q.rules.logic.push(rule);
  const roots = [id,...revisitRepresentatives(p,q)];
  invalidate(q,roots,p);
  const project = reconcile(p,q,roots,'规则更新，需核对作用范围、条件和响应');
  const source = project.sources.records.find(r=>r.owner===id && !r.field)!;
  source.state='pending';
  if (preset) Object.assign(source,{origin:'template',version:'1',locator:'T2/'+preset.code,note:'已按值复制功能预设'});
  return {id,project};
}

export function configureRule(p:StudioProject,fields:RuleSettings,existing?:string) {
  return applyRule(p,fields,existing);
}

export function applyRulePreset(p:StudioProject,input:RulePreset) {
  if (input.code==='permission' && !p.rules.inputs.some(i=>i.button===input.trigger && i.group===input.target))
    throw Error('许可预设必须对应按键的实际绑定');
  return applyRule(p,presetRule(input),undefined,input);
}

export function removeRule(p:StudioProject,id:string) {
  byId(p.rules.logic,id);
  if (impactOf(p,[id]).length) throw Error('规则仍有引用，请保留规则并核对用例或预期');
  const q = structuredClone(p);
  q.rules.logic = q.rules.logic.filter(r=>r.id!==id);
  if (q.studio.ruleInfo) q.studio.ruleInfo = q.studio.ruleInfo.filter(i=>i.owner!==id);
  const blocked=editIssues(p,q,id).find(i=>i.blocking);
  if (blocked) throw Error(blocked.detail);
  const roots = [id,...revisitRepresentatives(p,q)];
  invalidate(q,roots,p);
  return reconcile(p,q,roots,'规则移除，核对代表与响应');
}
