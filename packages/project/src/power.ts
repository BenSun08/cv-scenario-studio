import { customerSchema, type Customer } from '@cv/core';
import { invalidate, reviewField } from './authoring';
import type { StudioProject } from './engineering';
import { reconcile } from './impact';
import { newKey } from './order-records';

export type Retention = Customer['retention'][number];
export const retentionKey = (r:Pick<Retention,'kind'|'id'>) => r.kind+'/'+r.id;

export function powerSettings(p:StudioProject) {
  return p.rules.retention.map(r=>({...r.value}));
}

// Validate against engineering identities before projecting. Drafts may
// still contain devices whose installation is pending or disputed.
export function powerIssues(p:StudioProject,values=powerSettings(p)) {
  const seen = new Set<string>();
  const active = new Set(values.filter(v=>v.kind==='active').map(v=>v.id));
  const issues:string[] = [];
  const groups = new Map(p.rules.groups.map(g=>[g.id,g]));
  const unverified = new Set(p.studio.installations?.filter(d=>d.status!=='present').map(d=>d.owner));
  for (const [index,value] of values.entries()) {
    const {kind,id,resume}=value;
    const path = 'rules.json#/retention/'+index+'/value · '+retentionKey(value)+' · ';
    if (seen.has(retentionKey(value))) issues.push(path+'重复对象');
    seen.add(retentionKey(value));
    const action = kind==='door' || kind==='waiting' ? resume==='wait'||resume==='check' : resume==='restore';
    if (!action) issues.push(path+'再上电动作与对象能力不符');
    if (kind==='door') {
      if (!p.vehicle.doors.some(d=>d.id===id) || !p.rules.policies.some(r=>r.door===id))
        issues.push(path+'车门或门控策略失效');
    } else if (kind==='switch') {
      if (!p.devices.switches.some(d=>d.id===id) || unverified.has(id)) issues.push(path+'开关未安装或待核实');
    } else {
      const g = groups.get(id);
      if (!g) {issues.push(path+'请求组失效');continue;}
      if (kind==='waiting') {
        const op = g.operate;
        if (!op || !p.rules.policies.find(r=>r.door===op.door)?.[op.source].memory)
          issues.push(path+'暂存依赖已配置记忆的自助开门');
      } else if (kind==='active' && g.operate && !g.clear.length) {
        // A finite residual lamp survives this immediate request release.
        // Its feedback policy still needs an active entry in the archive.
        if (!g.lights.some(l=>l.residual && l.ms))
          issues.push(path+'开门动作执行后即结束，无活动请求或延续灯光可保留');
      } else if (kind==='feedback') {
        if (!active.has(id)) issues.push(path+'保留反馈需同时保留活动请求');
        if (!g.lights.length && !g.sound) issues.push(path+'请求未绑定灯光或声音');
        if (g.lights.some(l=>unverified.has(l.channel)) || g.sound && unverified.has(g.sound.device))
          issues.push(path+'反馈设备未安装或待核实');
      }
    }
  }
  return issues;
}

export function configurePower(p:StudioProject,values:Retention[]) {
  const parsed = customerSchema.shape.retention.safeParse(values);
  if (!parsed.success) {
    const item = parsed.error.issues[0]!;
    throw Error('请核对保留对象、时钟与再上电动作 · rules.json#/retention/'+item.path.join('/'));
  }
  const issues = powerIssues(p,parsed.data);
  if (issues.length) throw Error(issues.join(' · '));
  const q = structuredClone(p);
  const entries = new Map(parsed.data.map(value=>[retentionKey(value),value]));
  const roots = new Set<string>();
  q.rules.retention = q.rules.retention.filter(row=>{
    const key = retentionKey(row.value);
    const next = entries.get(key);
    entries.delete(key);
    if (next && row.value.clock===next.clock && row.value.resume===next.resume) return true;
    roots.add(row.id);
    roots.add(row.value.id);
    if (!next) return false;
    const old = row.value;
    row.value = next;
    for (const field of ['clock','resume'] as const) if (old[field]!==next[field])
      reviewField(q,row.id,'/value/'+field,row,old[field]);
    return true;
  });
  for (const value of entries.values()) {
    const id = newKey('retention');
    q.rules.retention.push({id,value});
    roots.add(id);roots.add(value.id);
  }
  if (!roots.size) return p;
  invalidate(q,[...roots],p);
  return reconcile(p,q,[...roots],'断电保留变化，复核时钟、恢复动作及相关预期');
}
