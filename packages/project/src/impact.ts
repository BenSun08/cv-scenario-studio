import { checkEngineering, type StudioProject } from './engineering';
import { inventory } from './exchange-map';
import { getField, linksOf, overrides, recordFor, syncRecords, type OriginRecord } from './order-records';

export type Impact = { id: string; kind: string; via: string; path: string; label: string };

// Traverse inverse uses once, including containment of steps and cases.
// A step's own expectations depend on the step even when they observe
// a different device. Never change authored expected values here.
export function impactOf(p: StudioProject, roots: string[]): Impact[] {
  const items = inventory(p);
  const byId = new Map(items.map(i => [i.id, i]));
  const next = new Map<string, { id: string; path: string }[]>();
  const append = (from: string, id: string, path: string) => {
    const rows = next.get(from) ?? [];
    rows.push({ id, path });
    next.set(from, rows);
  };
  // Power commands carry no object ID. Only an explicit vehicle scope
  // reaches them, not a change to a mount contained in the vehicle.
  if (roots.includes(p.vehicle.id)) {
    for (const flow of [...p.scenarios.flows,...p.verification.cases.map(c=>c.sequence)]) {
      for (const step of flow.steps) if (step.command?.kind==='power') {
        append(p.vehicle.id,step.id,byId.get(step.id)!.path + '/command');
      }
    }
  }
  for (const edge of linksOf(p)) {
    const path = edge.item.path + edge.field;
    append(edge.target, edge.owner, path);
    // The button and its request are siblings on a binding. Moving the
    // button can change the request's operating door or input source.
    if (edge.item.kind === 'InputBinding' && edge.field === '/group' && byId.has(edge.target))
      append(edge.owner, edge.target, path);
    if (edge.item.kind === 'Step' && edge.field.startsWith('/checks/') ||
      edge.item.kind === 'VerificationCase' && edge.field === '/sequence/id' ||
      edge.item.kind === 'Flow' && edge.field.startsWith('/steps/')) append(edge.owner, edge.target, path);
  }
  const result: Impact[] = [];
  const queue = [...new Set(roots)];
  const seen = new Set(queue);
  for (let i = 0; i < queue.length; i++) {
    const via = queue[i]!;
    for (const { id, path } of next.get(via) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id); queue.push(id);
      const { node, kind } = byId.get(id)!;
      const label = 'name' in node ? (node.name as { zh: string }).zh : id;
      result.push({ id, kind, via, path, label });
    }
  }
  return result;
}

export function changeSource(p: StudioProject, id: string, value: Pick<OriginRecord, 'origin' | 'locator' | 'version'>) {
  const row = p.sources.records.find(r => r.id === id);
  if (!row || [value.locator, value.version].some(x => !x.trim() || x.length > 1024)) throw Error('请填写来源位置与版本');
  const update = { origin: value.origin, version: value.version.trim(), locator: value.locator.trim() };
  if (row.origin === update.origin && row.version === update.version && row.locator === update.locator) return p;
  const linked = new Set([row.owner, ...impactOf(p, [row.owner]).map(r => r.id)]);
  const records = p.sources.records.map(r => !linked.has(r.owner) ? r : {
    ...r, ...(r.id === id ? update : {}), state: 'pending' as const, note: '来源变更，原核实结论已失效',
  });
  return { ...p, sources: { ...p.sources, records } };
}

type Gap = StudioProject['sources']['pending'][number];
const slot = (row: { owner: string; field: string }) => row.owner + '#' + row.field;

// Mutate only the private copy of a single authoring transaction.
// Preserve each dangling edge under its actual owner and field, so that
// a second edit can repair one link without clearing other links.
export function reconcile(before: StudioProject, copy: StudioProject, roots: string[], reason: string) {
  const prior = new Map(inventory(before).map(item => [item.id, item]));
  const watch = new Set([...roots, ...impactOf(before, roots).map(row => row.id)]);
  const objects = new Map(inventory(copy).map(item => [item.id, item]));
  copy.sources.records = copy.sources.records.filter(r => {
    const item = objects.get(r.owner);
    if (!item || r.field && getField(item.node, r.field) === undefined) {
      (copy.studio.previousFields ??= []).push(r);
      return false;
    }
    if (!r.field && watch.has(r.owner)) { r.state = 'pending'; r.note = reason; }
    return true;
  });
  syncRecords(copy);
  const records = copy.sources.records;
  const existing = new Map(records.map(r => [slot(r), r]));
  const old = new Map(copy.sources.pending.map(row => [slot(row), row]));
  const missing: Gap[] = [];
  for (const link of linksOf(copy)) {
    const { item, owner, field, target } = link;
    if (objects.has(target)) continue;
    const priorGap = old.get(slot(link));
    const expected = prior.get(target)?.kind ?? priorGap?.expected;
    if (!expected) throw Error('非预期失效引用 · ' + item.path + field);
    const row = existing.get(slot(link));
    if (row) row.state = 'pending';
    else records.push({ ...recordFor(item, 'manual', 'studio-4'), field, current: item.path + field,
      reference: target, checkedValue: target, state: 'pending', note: reason });
    missing.push(priorGap?.target === target ? priorGap : { owner, field, target, expected, reason });
  }
  copy.sources.pending = missing;
  copy.sources.overrides = overrides(records);
  checkEngineering(copy);
  return copy;
}
