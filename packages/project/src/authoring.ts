import type { StudioProject } from './engineering';
import { impactOf } from './impact';
import { controlEffects } from './control-links';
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
// Use the same possible effects as G3. For a change review we also
// invalidate references to inputs and bindings, even without a new event.
export function affectedChecks(p: StudioProject, ids: string[]) {
  const dirty = controlEffects(p,ids,link=>{
    for (const rule of p.rules.logic) {
      for (const subject of rule.scope) link(rule.id,subject);
    }
    for (const group of p.rules.groups) {
      if (group.operate) link(group.operate.door,group.id);
      for (const button of group.linked) link(group.id,button);
      for (const lamp of group.lights) {
        link(lamp.id,group.id);
        link(group.id,lamp.id);
      }
      if (group.sound) {
        link(group.sound.id,group.id);
        link(group.id,group.sound.id);
        link(group.id,group.sound.device);
      }
    }
    for (const input of p.rules.inputs) {
      link(input.id,input.button);
      link(input.group,input.button);
    }
  });
  const scopes = new Set(['Flow','Step','Expectation','Text','VerificationCase']);
  return impactOf(p,[...dirty]).filter(i=>scopes.has(i.kind));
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
