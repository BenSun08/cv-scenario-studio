import type { Words } from '@cv/core';
import { inventory, references } from './exchange-map';
import type { StudioProject } from './engineering';

export type OriginRecord = StudioProject['sources']['records'][number];
export type ObjectInfo = ReturnType<typeof inventory>[number];
export const newKey = (kind: string) => kind + '-' + crypto.randomUUID();

export function getField(node: object, field: string) {
  let value: unknown = node;
  for (const part of field.slice(1).split('/')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return undefined;
    value = Reflect.get(value, part);
  }
  return value;
}

// Only call for a pointer returned by references(), never a free-form path.
export function writeLink(node: object, field: string, target: string) {
  const split = field.lastIndexOf('/');
  const parent = split ? getField(node, field.slice(0, split)) : node;
  const key = field.slice(split + 1);
  if (!parent || typeof parent !== 'object' || !Object.hasOwn(parent, key)) throw Error('无法定位 · ' + field);
  Reflect.set(parent, key, target);
}

export function linksOf(p: StudioProject) {
  const items = inventory(p);
  const nodes = new Set(items.map(i => i.node as object));
  return items.flatMap(item => references(items, item, nodes)
    .filter(r => r.at !== 'manifest.json#/parent/project')
    .map(r => ({ owner: item.id, field: r.at.slice(item.path.length), target: r.target, item })));
}

// Only declared links can be presented as named objects. A note, part
// number or translation can contain exactly the same bytes as a device ID.
export function referencePaths(p: StudioProject) {
  return new Set(linksOf(p).map(({ item, field }) => item.path + field));
}

export function overrides(records: OriginRecord[]) {
  return records.filter(r => r.overridden).map(r => r.id);
}

export function recordFor(item: ObjectInfo, origin: OriginRecord['origin'], version: string): OriginRecord {
  return { id: newKey('source'), owner: item.id, field: '', current: item.path,
    state: 'verified', origin, version, locator: (origin === 'template' ? 'built-in/' : 'editor/') + item.id,
    reference: null, checkedValue: null, overridden: false, note: origin === 'template' ? '合成车型模板' : '编辑器录入' };
}

type FieldValue = OriginRecord['checkedValue'];
export function syncField(row: OriginRecord, value: FieldValue): OriginRecord {
  if (value === row.checkedValue) return row;
  const reference = row.overridden ? row.reference : row.checkedValue;
  return { ...row, reference, checkedValue: value, overridden: value !== reference, state: 'pending' };
}

// An initial input is identified by its list and target. The numeric
// JSON pointer can move when an earlier input is switched off.
function initialList(field: string) {
  return /^\/initial\/(on|open|obstructed)\/\d+$/.exec(field)?.[1] as 'on' | 'open' | 'obstructed' | undefined;
}

// Light edits avoid traversing or cloning the unmodified vehicle and flows.
// A removed array element cannot retain an active JSON pointer. Its review
// stays on file and its owner must be checked again.
export function refreshFields(p: StudioProject, node: { id: string }) {
  if (!p.sources.records.some(r => r.owner === node.id && r.field)) return p;
  const previous = [];
  const moved = new Map<string,string>();
  let records: OriginRecord[] = [];
  for (const row of p.sources.records) {
    if (row.owner !== node.id || !row.field) { records.push(row); continue; }
    const list = node===p.order && initialList(row.field);
    if (list && typeof row.checkedValue==='string') {
      const index = p.order.initial[list].indexOf(row.checkedValue);
      if (index<0) { previous.push(row); continue; }
      const field = '/initial/'+list+'/'+index;
      if (field!==row.field) moved.set(row.field,field);
      records.push(field===row.field ? row : {...row,field,current:'order.json#'+field});
      continue;
    }
    const value = getField(node, row.field);
    if (value === undefined) { previous.push(row); continue; }
    if (value !== null && !['string','number','boolean'].includes(typeof value)) throw Error('来源字段失效 · ' + row.current);
    records.push(syncField(row, value as FieldValue));
  }
  const studio = { ...p.studio };
  if (previous.length) {
    studio.previousFields = [...studio.previousFields ?? [], ...previous];
    records = records.map(r => r.owner === node.id && !r.field ?
      { ...r, state: 'pending', note: '已有字段被移除，请核查原记录' } : r);
  }
  const pending = moved.size ? p.sources.pending.map(gap=>{
    const field = gap.owner===node.id && moved.get(gap.field);
    return field ? {...gap,field} : gap;
  }) : p.sources.pending;
  return { ...p, studio, sources: { ...p.sources, records, pending, overrides: overrides(records) } };
}

// Use only on a private transaction, before reconcile refreshes paths.
// A field such as /outside/requires/1/on belongs to that switch even
// when an earlier requirement is removed. Keep the original audit row.
export function reindexLinks(p: StudioProject, owner: string, list: string, before: string[], after: string[]) {
  if (before.every((id, i) => after[i] === id)) return;
  const next = new Map(after.map((id, i) => [id, i]));
  if (next.size !== after.length || new Set(before).size !== before.length)
    throw Error('关联对象重复，请先核对 · ' + owner + list);
  function update(row: { owner: string; field: string }) {
    if (row.owner !== owner || !row.field.startsWith(list + '/')) return true;
    const [index, ...rest] = row.field.slice(list.length + 1).split('/');
    const target = before[Number(index)];
    const position = target === undefined ? undefined : next.get(target);
    if (position === undefined) return false;
    row.field = [list,position,...rest].join('/');
    return true;
  }
  p.sources.records = p.sources.records.filter(row => {
    if (update(row)) return true;
    (p.studio.previousFields ??= []).push(row);
    return false;
  });
  p.sources.pending = p.sources.pending.filter(update);
}

export function manualValue(p: StudioProject, owner: string, field: string, before: FieldValue, value: FieldValue) {
  if (before === value) return;
  const item = inventory(p).find(item => item.id === owner);
  if (!item) throw Error('找不到来源对象');
  const records = p.sources.records;
  const existing = records.find(r => r.owner === owner && r.field === field);
  if (existing) Object.assign(existing, syncField(existing, value));
  else records.push({ ...recordFor(item, 'manual', 'studio-4'), field, current: item.path + field,
    reference: before, checkedValue: value, overridden: true, note: '工程师手动录入' });
  p.sources.overrides = overrides(records);
}

// Refresh only locators and values affected by this transaction. Existing
// reviews of unrelated fields, including private cases, are preserved.
export function syncRecords(p: StudioProject, origin: 'template' | 'manual' = 'manual') {
  const known = new Set(p.translations.entries.map(t => t.owner));
  for (const { node, id, kind } of inventory(p)) {
    if (known.has(id) || kind !== 'Order' && !('name' in node)) continue;
    const model = kind === 'Order';
    const words = model ? p.order.model : (node as { id: string; name: Words }).name;
    p.translations.entries.push({ id: newKey('text'), owner: id, field: model ? 'model' : 'name',
      parameter: null, override: null, reviewed: { ...words }, verified: true });
  }
  const items = inventory(p);
  const owners = new Map(items.map(i => [i.id, i]));
  const recorded = new Set<string>();
  for (const r of p.sources.records) {
    const item = owners.get(r.owner);
    if (!item) throw Error('来源失去对象 · ' + r.owner);
    r.current = item.path + r.field;
    if (!r.field) { recorded.add(r.owner); continue; }
    const value = getField(item.node, r.field);
    if (value !== null && typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
      throw Error('来源字段失效 · ' + r.current);
    Object.assign(r, syncField(r, value));
  }
  for (const item of items) if (!recorded.has(item.id)) {
    const kind = item.kind === 'Order' || item.kind === 'Project' ? 'manual' : origin;
    p.sources.records.push(recordFor(item, kind, kind === 'template' ? p.manifest.resources : 'studio-4'));
  }
  p.sources.overrides = overrides(p.sources.records);
}

export function inspectBatch(p: StudioProject) {
  const blocked = new Set(p.sources.pending.map(t => t.owner));
  for (const row of p.studio.installations ?? []) if (row.status === 'unknown') blocked.add(row.owner);
  return p.sources.records.filter(r => r.state === 'pending').map(r => ({
    id: r.id, owner: r.owner, field: r.field, origin: r.origin, locator: r.locator,
    reason: blocked.has(r.owner) ? '先处理失效引用或核实实装' : '',
  }));
}

export function confirmSources(p: StudioProject, ids: string[], basis: string) {
  const note = basis.trim();
  if (!note || note.length > 1024) throw Error('填写 1–1024 字核实依据');
  const selected = new Set(ids);
  const available = new Set(inspectBatch(p).filter(x => !x.reason).map(x => x.id));
  if (!selected.size || selected.size !== ids.length || ids.some(id => !available.has(id)))
    throw Error('所选项已变更或仍有待解决的问题');
  const records = p.sources.records.map(r => selected.has(r.id) ? { ...r, state: 'verified' as const, note } : r);
  return { ...p, sources: { ...p.sources, records } };
}

export function directUses(p: StudioProject, id: string) {
  return linksOf(p).filter(e => e.target === id).map(({ owner, field, item }) => ({
    owner, field, kind: item.kind, path: item.path + field,
  }));
}
