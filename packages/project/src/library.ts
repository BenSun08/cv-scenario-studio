import { customerSchema, id } from '@cv/core';
import { z } from 'zod';
import type { StudioProject } from './engineering';
import { modelName, modelNames, orderNumber } from './orders';

const brief = z.strictObject({
  project: id, snapshot: id, revision: z.int().positive(), workingSave: z.int().nonnegative(),
  number: z.string().trim().min(1).max(100), updated: z.iso.datetime(),
  layout: customerSchema.shape.layout, model: z.string().min(1).max(1024), doors: z.int().min(2).max(4),
  device: z.string().max(1_000_000), feature: z.string().max(1_000_000), flows: z.int().nonnegative(),
  buttons: z.int().nonnegative(), sections: customerSchema.shape.body.unwrap(),
});

export type OrderSummary = z.infer<typeof brief>;
export type SearchFilter = Partial<{
  number: string; model: string; doors: number; device: string; feature: string; after: string; before: string;
}>;

export function summarizeOrder(p: StudioProject, modified: string): OrderSummary {
  const { layout, doors, body } = p.vehicle;
  const { buttons, switches, channels, sensors } = p.devices;
  const m = p.manifest;
  return {
    number: orderNumber(p), project: m.id, snapshot: m.snapshot, revision: m.revision, workingSave: m.workingSave,
    model: modelName(p), layout, doors: doors.length, sections: body, updated: p.studio.savedAt ?? modified,
    flows: p.scenarios.flows.length, buttons: buttons.length,
    device: [...buttons.map(b => [b.id, b.name.zh, b.name.en, b.symbol, b.material, '按钮']),
      ...switches.map(s => [s.id, s.name.zh, s.name.en, s.kind, '开关']),
      ...channels.map(c => [c.id, c.icon, c.icon === 'driver' ? '司机 STOP' : '仪表']),
      ...sensors.map(s => [s.id, '防夹传感器']), p.devices.buzzer.id, '蜂鸣器'].flat().join(' '),
    feature: [...p.scenarios.scenes, ...p.rules.groups, ...p.scenarios.flows]
      .flatMap(s => [s.id, s.name.zh, s.name.en]).concat(p.rules.logic.map(r => r.id),
        buttons.map(b => b.service), doors.map(d => d.kind)).join(' '),
  };
}

// This fixture receipt is deliberately not a delivery archive. There are
// no paths or other files to follow, even when the summary is damaged.
export function archiveReceipt(json: string): OrderSummary {
  if (new TextEncoder().encode(json).length > 65536) throw Error('归档清单超限');
  const data = z.strictObject({ schema: z.literal('synthetic-archive/1'), order: brief }).parse(JSON.parse(json));
  if (Number(data.order.layout.at(-1)) !== data.order.doors) throw Error('归档门数不一致');
  return data.order;
}

function localDay(updated: string) {
  const d = new Date(updated);
  const pad = (n: number) => String(n).padStart(2, '0');
  return [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
}
export function listOrders<T extends OrderSummary>(rows: T[], f: SearchFilter): T[] {
  const match = (label: string, query = '') => label.toLowerCase().includes(query.trim().toLowerCase());
  return rows.filter(r => match(r.number, f.number) && match(r.model + ' ' + modelNames[r.layout] + ' ' + r.layout, f.model) &&
    (!f.doors || f.doors === r.doors) && match(r.device, f.device) && match(r.feature, f.feature) &&
    (!f.after || localDay(r.updated) >= f.after) && (!f.before || localDay(r.updated) <= f.before));
}

export type Difference = { path: string; before: unknown; after: unknown };
export function changes(a: unknown, b: unknown, path = '', out: Difference[] = [], limit = 500) {
  if (a === b || out.length >= limit) return out;
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const key of keys) {
      const sub = path ? path + '/' + key : key + '.json#';
      changes(Reflect.get(a, key), Reflect.get(b, key), sub, out, limit);
      if (out.length >= limit) break;
    }
  } else out.push({ path, before: a, after: b });
  return out;
}

export const relations = {
  same: '同一副本', conflict: '快照身份相同但内容不同', ancestor: '较早的祖先', descendant: '后续保存',
  fork: '同工程分叉', namesake: '同名异单', reference: '参考来源', unknown: '来源未确认',
};
function relationship(a: StudioProject, b: StudioProject, identical: boolean): keyof typeof relations {
  const x = a.manifest, y = b.manifest;
  if (x.id !== y.id) {
    if (b.studio.reference?.project === x.id || a.studio.reference?.project === y.id) return 'reference';
    return orderNumber(a) === orderNumber(b) ? 'namesake' : 'unknown';
  }
  if (x.snapshot === y.snapshot) return identical ? 'same' : 'conflict';
  const aParents = new Set(a.studio.history);
  const bParents = new Set(b.studio.history);
  if (x.parent?.project === x.id) aParents.add(x.parent.snapshot);
  if (y.parent?.project === y.id) bParents.add(y.parent.snapshot);
  if (aParents.has(y.snapshot) && bParents.has(x.snapshot)) return 'conflict';
  if (aParents.has(y.snapshot)) return 'ancestor';
  if (bParents.has(x.snapshot)) return 'descendant';
  return [...aParents].some(id => bParents.has(id)) ? 'fork' : 'unknown';
}
export function compareOrders(a: StudioProject, b: StudioProject) {
  const differences = changes(a, b);
  return { relation: relationship(a, b, differences.length === 0), differences };
}
