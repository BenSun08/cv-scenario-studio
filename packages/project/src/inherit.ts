import { id } from '@cv/core';
import { checkEngineering, type StudioProject } from './engineering';
import { inventory } from './exchange-map';
import { businessNumber } from './orders';
import { getField, linksOf, newKey, overrides, refreshFields, syncRecords, writeLink, type OriginRecord } from './order-records';

export type Gap = StudioProject['sources']['pending'][number];

export function replacements(p: StudioProject, gap: Gap) {
  const objects = inventory(p);
  const owner = objects.find(x => x.id === gap.owner);
  if (!owner) return [];
  const parentField = gap.field.slice(0, gap.field.lastIndexOf('/'));
  const parent = parentField && getField(owner.node, parentField);
  const anchor = p.vehicle.mounts.find(m => m.id === gap.owner);
  function accepts(id: string) {
    if (Array.isArray(parent) && parent.includes(id)) return false;
    if (gap.expected === 'Leaf') {
      const door = p.vehicle.doors.find(d => d.id === anchor?.door);
      return door?.leaves.some(l => l.id === id) ?? false;
    }
    if (gap.expected === 'Door' && gap.field === '/door') {
      if (owner?.kind === 'DoorPolicy') return !p.rules.policies.some(r => r.door === id);
      if (owner?.kind === 'Obstruction') return !p.devices.sensors.some(s => s.door === id);
      if (anchor?.leaf) return p.vehicle.doors.find(d => d.id === id)?.leaves.some(l => l.id === anchor.leaf) ?? false;
    }
    return !p.studio.installations?.some(r => r.owner === id && r.status !== 'present');
  }
  return objects.filter(item => item.kind === gap.expected && item.id !== gap.owner && accepts(item.id))
    .map(({ id, kind, node }) => ({ id, kind, name: 'name' in node ? (node.name as { zh: string }).zh : id }));
}

export function reconnect(p: StudioProject, gap: Gap, target: string) {
  const q = structuredClone(p);
  const match = q.sources.pending.find(row => row.owner === gap.owner && row.field === gap.field && row.target === gap.target);
  if (!match || !replacements(q, match).some(candidate => candidate.id === target)) throw Error('目标不兼容或失效引用已改变');
  const edge = linksOf(q).find(e => e.owner === match.owner && e.field === match.field && e.target === match.target);
  if (!edge) throw Error('找不到待修复的引用');
  writeLink(edge.item.node, edge.field, target);
  if (q.studio.initialSource && match.owner === q.order.id && match.field.startsWith('/initial/'))
    q.studio.initialSource.after = structuredClone(q.order.initial);
  q.sources.pending = q.sources.pending.filter(t => t !== match);
  syncRecords(q);
  checkEngineering(q);
  return q;
}

function parentOf(p: StudioProject) {
  return { project: p.manifest.id, snapshot: p.manifest.snapshot, revision: p.manifest.revision };
}

export function continueRevision(p: StudioProject): StudioProject {
  const copy = structuredClone(p);
  const m = copy.manifest;
  m.parent = parentOf(p);
  m.snapshot = newKey('revision');
  m.workingSave = 0;
  m.revision++;
  copy.studio.history.push(p.manifest.snapshot);
  copy.studio.savedAt = null;
  syncRecords(copy);
  checkEngineering(copy);
  return copy;
}

function retainFlows(copy: StudioProject, ids: string[]) {
  const selected = new Set(ids);
  const flows = copy.scenarios.flows.filter(f => selected.has(f.id));
  if (flows.length !== ids.length) throw Error('继承流程无效或重复');
  const removed = new Set<string>();
  for (const f of copy.scenarios.flows) {
    if (selected.has(f.id)) continue;
    removed.add(f.id);
    for (const s of f.steps) {
      removed.add(s.id);
      for (const c of s.checks) removed.add(c.id);
    }
  }
  copy.scenarios.flows = flows;
  // Inheriting a flow is independent of future delivery selection.
  copy.scenarios.selected = [];
  copy.translations.entries = copy.translations.entries.filter(t => {
    if (!removed.has(t.owner)) return true;
    removed.add(t.id);
    return false;
  });
  copy.sources.records = copy.sources.records.filter(r => !removed.has(r.owner));
  copy.sources.pending = copy.sources.pending.filter(r => !removed.has(r.owner) &&
    !(r.owner === copy.scenarios.id && r.field.startsWith('/selected/')));
  return refreshFields(copy, copy.scenarios);
}

// Only schema-declared links are rewritten. Vocabulary keys are scoped to
// a project and keep their canonical values, just like the pinned assets.
export function referenceOrder(p: StudioProject, raw: string, flows = p.scenarios.flows.map(f => f.id)) {
  const number = businessNumber(raw);
  const copy = retainFlows(structuredClone(p), flows);
  const items = inventory(copy);
  const edges = linksOf(copy);
  const fixed = new Set(['Vehicle', 'Section', 'Scene', 'Asset']);
  const reserved = new Set([...items.map(i => i.id), ...copy.sources.pending.map(t => t.target)]);
  const map = new Map<string, string>();
  for (const item of items) {
    const next = fixed.has(item.kind) ? item.id :
      item.kind === 'Order' && id.safeParse(number).success && !reserved.has(number) ? number : newKey(item.kind);
    map.set(item.id, next);
  }
  const mapped = (id: string) => map.get(id) ?? id;
  for (const { target, item, field } of edges) if (map.has(target)) writeLink(item.node, field, mapped(target));
  for (const item of items) item.node.id = mapped(item.id);
  const m = copy.manifest;
  m.parent = parentOf(p);
  m.snapshot = newKey('draft');
  m.revision = 1;
  m.workingSave = 0;
  copy.studio = { ...copy.studio, number, history: [], savedAt: null, reference: parentOf(p),
    mapping: [...map].map(([from, to]) => ({ from, to })) };
  if (copy.studio.installations) for (const r of copy.studio.installations) r.owner = mapped(r.owner);
  if (copy.studio.initialSource) {
    copy.studio.initialSource = { ...copy.studio.initialSource, after: copy.order.initial };
    for (const field of ['on','open','obstructed'] as const)
      copy.studio.initialSource.before[field] = copy.studio.initialSource.before[field].map(mapped);
  }
  for (const gap of copy.sources.pending) gap.owner = mapped(gap.owner);
  const byOwner = new Map(items.map(item => [item.id, item]));
  for (const row of copy.sources.records) {
    const item = byOwner.get(row.owner)!;
    row.id = newKey('source');
    if (row.field) row.checkedValue = getField(item.node, row.field) as OriginRecord['checkedValue'];
    if (!row.field) {
      row.origin = 'reference';
      row.version = p.manifest.snapshot;
      row.locator = p.manifest.id + '/' + item.id;
    }
    row.owner = mapped(row.owner);
    row.state = 'pending';
    row.note = '来自参考订单，核对后方可使用';
  }
  copy.sources.overrides = overrides(copy.sources.records);
  syncRecords(copy);
  checkEngineering(copy);
  return copy;
}
