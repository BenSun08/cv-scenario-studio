import type { Source } from '@cv/core';
import { invalidate, mappedOrigin, reviewField } from './authoring';
import { checkEngineering, type StudioProject } from './engineering';
import { overrides } from './order-records';
import { installation } from './orders';

export const openSources = ['manual','inside','outside'] as const;
type Address = { door: string; policy: string; source: Source };
export type DelayEdit = Address & { button?: string; value: number | 'basis' | 'reference' };
const fieldFor = (source: Source) => '/' + source + '/close/ms';
const valid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0 && v <= 3600000;
export const delayKey = (r: Address) => [r.policy, r.door, r.source].join('/');

export function delayMatrix(p: StudioProject, reference?: StudioProject) {
  const issues = new Set(p.sources.pending.map(g => g.owner));
  const buttons = new Map<string,string[]>();
  const groups = new Map(p.rules.groups.map(g => [g.id,g]));
  const installed = new Set(p.devices.buttons.filter(b => !issues.has(b.id) && !issues.has(b.mountId) &&
    installation(p,b.id) === 'present').map(b => b.id));
  for (const i of p.rules.inputs) {
    const action = groups.get(i.group)?.operate;
    if (!action || issues.has(i.id) || issues.has(i.group) || !installed.has(i.button)) continue;
    const key = action.door + '/' + action.source;
    const list = buttons.get(key) ?? [];
    list.push(i.button);
    buttons.set(key,list);
  }
  return p.rules.policies.flatMap(policy => {
    const { door,id,sensorId } = policy;
    const sensor = p.devices.sensors.find(s => s.id === sensorId && s.door === door);
    const from = mappedOrigin(p,id,reference);
    const old = reference?.rules.policies.find(r => r.id === from && r.door === mappedOrigin(p,door,reference));
    const checkedSensor = sensor && installation(p,sensor.id) === 'present' &&
      !p.sources.records.some(r => r.owner === sensor.id && r.state === 'pending');
    return openSources.map(source => {
      const field = fieldFor(source);
      const ms = policy[source].close?.ms;
      const record = p.sources.records.find(r => r.owner === id && r.field === field);
      const basis = valid(record?.reference) ? record.reference : undefined;
      const original = old?.[source].close?.ms;
      const reasons = [];
      if (!ms) reasons.push('仅手动关闭');
      if (!policy.sensor || !sensor) reasons.push('未配防夹或防夹引用失效');
      else if (!checkedSensor) reasons.push('防夹未装或实装待核实');
      if (issues.has(id) || issues.has(door) || issues.has(sensorId ?? '') ||
        !p.vehicle.doors.some(d => d.id === door) || p.rules.policies.filter(r => r.door === door).length !== 1)
        reasons.push('门策略引用失效');
      return { door, policy:id, source, ms, record, basis, original, reason: reasons.join(' · '),
        buttons: buttons.get(door + '/' + source) ?? [], provenance: record ?? p.sources.records.find(r => r.owner === id && !r.field) };
    });
  });
}
export type DelayCell = ReturnType<typeof delayMatrix>[number];

export function planDelays(p: StudioProject, edits: DelayEdit[], reference?: StudioProject) {
  const cells = new Map(delayMatrix(p,reference).map(row => [delayKey(row),row]));
  const grouped = new Map<string,DelayEdit[]>();
  for (const edit of edits) {
    const key = delayKey(edit);
    const list = grouped.get(key) ?? [];
    list.push(edit);
    grouped.set(key,list);
  }
  const rows = [...grouped].map(([key, entries]) => {
    const cell = cells.get(key);
    let reason = !cell ? '门或来源已变更' : cell.reason;
    const values = new Set<number>();
    for (const e of entries) {
      if (e.button !== undefined && !cell?.buttons.includes(e.button)) reason = '按钮关联已变更';
      const ms = e.value === 'reference' ? cell?.original : e.value === 'basis' ? cell?.basis : e.value;
      if (typeof e.value === 'number' && !valid(ms)) throw Error('请输入 0.001–3600 秒，最多三位小数');
      if (valid(ms)) values.add(ms);
      else reason ||= e.value === 'reference' ? '缺少匹配的参考快照或对象映射' : '未留存字段依据值';
    }
    const conflict = values.size > 1;
    const next = [...values][0];
    if (conflict) reason = '拟用值冲突，请统一或移除该目标';
    if (next === cell?.ms) reason ||= '值未变化';
    return { key, entries, cell, reason, next, values:[...values], conflict };
  });
  return { rows, changes:rows.filter(r => !r.reason).length, conflict:rows.some(r => r.conflict) };
}

export function applyDelays(p: StudioProject, edits: DelayEdit[], reference?: StudioProject) {
  const plan = planDelays(p,edits,reference);
  if (plan.conflict) throw Error('存在拟用值冲突');
  if (!plan.changes) return p;
  const copy = structuredClone(p);
  const roots = new Set<string>();
  for (const {cell,next,reason} of plan.rows) {
    if (reason || !cell || !next) continue;
    const policy = copy.rules.policies.find(r => r.id === cell.policy)!;
    const close = policy[cell.source].close!;
    const before = close.ms;
    close.ms = next;
    reviewField(copy,policy.id,fieldFor(cell.source),policy,before);
    roots.add(policy.id);
  }
  copy.sources.overrides = overrides(copy.sources.records);
  invalidate(copy,[...roots]);
  checkEngineering(copy);
  return copy;
}
