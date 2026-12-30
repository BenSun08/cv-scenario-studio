import type { StudioProject } from './engineering';
import { impactOf } from './impact';
import { getField, type OriginRecord } from './order-records';

// A normalized content hash is checked by the library when it resolves a
// snapshot. The editor holds that read-only copy separately from undo history.
export type ReferenceCopy = { project?: StudioProject; reason?: string };

export function mappedOrigin(p: StudioProject, id: string, reference?: StudioProject) {
  const key = p.studio.reference;
  if (!key || !reference || reference.manifest.id !== key.project ||
    reference.manifest.snapshot !== key.snapshot || reference.manifest.revision !== key.revision) return;
  const rows = p.studio.mapping?.filter(m => m.to === id);
  if (rows?.length !== 1) return;
  const from = rows[0]!.from;
  return p.studio.mapping!.filter(m => m.from === from).length === 1 ? from : undefined;
}

// Keep independent checks and their wording untouched. Business changes
// invalidate the use of previous evidence, including the explained path.
// Follow both ends of an input binding and the group reached through a rule.
export function affectedChecks(p: StudioProject, ids: string[]) {
  const dirty = new Set(ids);
  for (const policy of p.rules.policies) if (dirty.has(policy.id)) dirty.add(policy.door);
  for (const rule of p.rules.logic) if (dirty.has(rule.id)) {
    for (const subject of rule.scope) dirty.add(subject);
    for (const op of [...rule.hit, ...rule.miss]) dirty.add(op.id);
  }
  for (const group of p.rules.groups) {
    if (dirty.has(group.operate?.door ?? '') || group.lights.some(l => dirty.has(l.id))) dirty.add(group.id);
    if (dirty.has(group.id)) {
      if (group.operate) dirty.add(group.operate.door);
      for (const lamp of group.lights) dirty.add(lamp.channel);
    }
  }
  for (const input of p.rules.inputs) if (dirty.has(input.id) || dirty.has(input.group)) dirty.add(input.button);
  const impacts = impactOf(p,[...dirty]);
  const scopes = new Set(['Flow','Expectation','Text','VerificationCase']);
  return impacts.filter(i => scopes.has(i.kind));
}

export function invalidate(p: StudioProject, ids: string[], before?: StudioProject) {
  if (!p.scenarios.flows.length && !p.verification.cases.length && !p.translations.entries.length) return;
  const touched = new Set(p.studio.recheck);
  if (before) for (const r of affectedChecks(before,ids)) touched.add(r.id);
  for (const r of affectedChecks(p,ids)) touched.add(r.id);
  if (touched.size) p.studio.recheck = [...touched];
}

// A missing field basis stays missing. A field first edited from an actual
// template value takes its source from the template's owning object.
export function reviewField(p: StudioProject, owner: string, field: string, node: object, before: OriginRecord['checkedValue']) {
  const records = p.sources.records;
  const parent = records.find(r => r.owner === owner && !r.field);
  if (!parent) throw Error('缺少字段来源 · ' + owner);
  const value = getField(node,field);
  if (value !== null && typeof value !== 'number' && typeof value !== 'string' && typeof value !== 'boolean')
    throw Error('字段值无效 · ' + field);
  const existing = records.find(r => r.owner === owner && r.field === field);
  if (existing && existing.checkedValue !== before) throw Error('字段来源已过期 · ' + field);
  const row = existing ?? { ...parent, id: 'source-' + crypto.randomUUID(), field,
    current: parent.current + field, reference: before };
  row.checkedValue = value;
  row.overridden = value !== row.reference;
  row.state = 'pending';
  if (!existing) records.push(row);
}
