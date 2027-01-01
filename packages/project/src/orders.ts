import { id, type Customer, type Initial } from '@cv/core';
import { checkEngineering, sampleCapabilities, type ResourceReference, type StudioProject } from './engineering';
import { invalidate } from './authoring';
import { powerIssues } from './power';
import { diagnoseRules } from './logic-diagnostics';
import { compileGraph } from './exchange';
import { inventory } from './exchange-map';
import { fleet } from './model-template';
import { manualValue, newKey, refreshFields, syncRecords } from './order-records';

type Layout = Customer['layout'];
export type NewOrder = { number: string; language: Customer['language']; layout: Layout };
export const modelNames: Record<Layout, string> = {
  'solo-2': '单节两门', 'solo-3': '单节三门', 'artic-3': '铰接三门', 'artic-4': '铰接四门',
};

export function bodyPreset(layout: Layout): NonNullable<Customer['body']> {
  if (layout === 'solo-2') return { jointMm: 0, sections: [
    { id: 'front', lengthMm: 11400, axlesMm: [2850, 8850], stationsMm: [1140, 6550] },
  ] };
  if (layout === 'solo-3') return { jointMm: 0, sections: [
    { id: 'front', lengthMm: 12000, axlesMm: [2850, 8650], stationsMm: [1140, 6100, 10650] },
  ] };
  return { jointMm: 1100, sections: [
    { id: 'front', lengthMm: 9500, axlesMm: [2850, 8200], stationsMm: [1140, 6400] },
    { id: 'rear', lengthMm: 7400, axlesMm: [4400], stationsMm: layout === 'artic-4' ? [1850, 6300] : [1850] },
  ] };
}

export function orderNumber(p: StudioProject) { return p.studio.number ?? p.order.id; }

export function businessNumber(raw: string) {
  const number = raw.trim();
  if (!number || number.length > 100 || /[\p{Cc}]/u.test(number)) throw Error('订单号应为 1–100 个可见字符');
  return number;
}

export function modelName(p: StudioProject) {
  const { sections, jointMm } = p.vehicle.body;
  const length = (jointMm + sections.reduce((n, s) => n + s.lengthMm, 0)) / 1000;
  return p.order.model.zh.replaceAll('{length}', String(length));
}

export function createOrder(spec: NewOrder, resources: ResourceReference[]): StudioProject {
  const number = businessNumber(spec.number);
  const o = fleet(spec.layout);
  const audio = resources.find(r => r.type === 'audio');
  if (!audio) throw Error('缺少标准声音资源');
  const key = newKey('order');
  const p: StudioProject = {
    manifest: {
      id: newKey('project'), orderId: key, snapshot: newKey('draft'), application: '0.1.0', format: 4,
      minimumReader: 4, parent: null, revision: 1, workingSave: 0, deliveryRevision: null, customer: o.format,
      engine: o.engine, player: o.player, resources: o.resources, required: [...sampleCapabilities],
    },
    order: { id: key, model: { en: 'Aster {length} · City bus', zh: '星辰 {length} 米' + modelNames[spec.layout] },
      note: '合成订单', language: spec.language, initial: o.initial },
    vehicle: { id: 'vehicle', layout: spec.layout, body: bodyPreset(spec.layout),
      doors: o.doors.map(({ id, section, kind }) => ({ id, section, kind,
        leaves: Array.from({ length: Number(kind.at(-1)) }, (_, i) => ({ id: id + '-leaf-' + (i + 1) })) })),
      // Separate the wall call and door release on new orders. Imported
      // projects retain the original coordinates, including shared points.
      mounts: o.buttons.map(({ id, door, mount, leaf, u, height, service }) => ({
        id: 'mount-' + id, door, mount, leaf: leaf === null ? null : door + '-leaf-' + leaf, u,
        height: mount === 'wall' && service === 'alight' ? 1020 : height,
      })),
    },
    devices: {
      types: (['button', 'switch', 'indicator', 'obstruction', 'buzzer'] as const)
        .map(role => ({ role, id: 'type-' + role, version: o.resources })),
      buttons: o.buttons.map(({ id, name, service, quantity, symbol, backlight }) => ({
        id, name, service, quantity, symbol, backlight, type: 'type-button', mountId: 'mount-' + id, material: '未填写',
      })),
      switches: o.switches.map(s => ({ ...s, type: 'type-switch' })),
      channels: o.channels.map(c => ({ ...c, type: 'type-indicator' })),
      sensors: o.doors.filter(d => d.sensor).map(d => ({ id: 'beam-' + d.id, door: d.id, type: 'type-obstruction' })),
      buzzer: { id: 'cab-buzzer', type: 'type-buzzer', sound: audio.id },
    },
    rules: {
      inputs: o.buttons.map(b => ({ id: 'input-' + b.id, button: b.id, group: b.group })),
      policies: o.doors.map(({ id, section: _section, kind: _kind, ...settings }) => ({
        id: 'policy-' + id, door: id, ...settings, sensorId: settings.sensor ? 'beam-' + id : null,
      })),
      groups: o.groups.map(g => ({ ...g, sound: g.sound && { ...g.sound, id: 'sound-' + g.id, device: 'cab-buzzer' } })),
      logic: [], retention: [],
    },
    assets: { references: structuredClone(resources.filter(r => !r.id.startsWith('extension-'))) },
    scenarios: { id: 'selection', scenes: o.scenes, free: true, flows: [], selected: [] },
    verification: { version: 'casebook-1', cases: [] },
    sources: { records: [], pending: [], overrides: [] },
    translations: { entries: [] },
    studio: { number, savedAt: null, history: [] },
  };
  if (id.safeParse(number).success && !inventory(p).some(item => item.id === number)) {
    p.order.id = number;
    p.manifest.orderId = number;
  }
  syncRecords(p, 'template');
  const label = p.translations.entries.find(e => e.owner === p.order.id)!;
  label.parameter = { owner: 'vehicle', token: 'length', unit: 'm' };
  label.reviewed = { zh: modelName(p), en: p.order.model.en.replace('{length}',
    String((p.vehicle.body.sections.reduce((n, s) => n + s.lengthMm, 0) + p.vehicle.body.jointMm) / 1000)) };
  return p;
}

export function initialChange(p: StudioProject, input: Initial): StudioProject {
  const check = (list: Exclude<keyof Initial,'power'>, allowed: string[]) => {
    const ids = input[list];
    const pending = p.sources.pending.filter(g=>g.owner===p.order.id && g.field.startsWith('/initial/'+list+'/'));
    if (pending.some(g=>!ids.includes(g.target))) throw Error('请先在来源核实中确认未决的初态引用');
    const accepted = new Set([...allowed,...pending.map(g=>g.target)]);
    if (new Set(ids).size !== ids.length || ids.some(key => !accepted.has(key))) throw Error('初态引用无效或重复');
  };
  const active = (owner: string) => !p.studio.installations?.some(r => r.owner === owner && r.status !== 'present');
  check('on', p.devices.switches.filter(s => active(s.id)).map(s => s.id));
  check('open', p.vehicle.doors.map(d => d.id));
  check('obstructed', p.devices.sensors.filter(s => active(s.id)).map(s => s.door));
  const order = { ...p.order, initial: structuredClone(input) };
  return refreshFields({ ...p, order, studio: { ...p.studio,
    initialSource: { before: p.studio.initialSource?.before ?? p.order.initial, after: order.initial, origin: 'manual' },
  } }, order);
}

type Status = NonNullable<StudioProject['studio']['installations']>[number]['status'];
export function installation(p: StudioProject, owner: string) {
  const row = p.studio.installations?.find(r => r.owner === owner);
  if (row && row.status !== 'present') return row.status;
  if (p.devices.switches.some(s => s.id === owner)) return p.order.initial.on.includes(owner) ? 'on' : 'off';
  return 'present';
}

export function setInstallation(p: StudioProject, owner: string, status: Status, quantity?: number | null) {
  const copy = structuredClone(p);
  const button = copy.devices.buttons.find(b => b.id === owner);
  const records = copy.studio.installations ?? [];
  const previous = records.find(r => r.owner === owner);
  const count = quantity === undefined ? button ? button.quantity : previous ? previous.quantity : 1 : quantity;
  if (count !== null && (!Number.isSafeInteger(count) || count < 1)) throw Error('实装数量应为正整数，未知请留空');
  if (button) {
    manualValue(copy, owner, '/quantity', button.quantity, count);
    button.quantity = count;
  }
  const source = copy.sources.records.find(r => r.owner === owner && !r.field);
  if (source && status === 'unknown') { source.state = 'pending'; source.note = '设备实装有待核实'; }
  copy.studio.installations = [...records.filter(r => r.owner !== owner), { owner, status, quantity: count }];
  if (status !== 'present') {
    const initial = copy.order.initial;
    const sensor = copy.devices.sensors.find(s => s.id === owner);
    initial.on = initial.on.filter(id => id !== owner);
    if (sensor) initial.obstructed = initial.obstructed.filter(id => id !== sensor.door);
    if (copy.studio.initialSource) copy.studio.initialSource.after = initial;
  }
  const next = refreshFields(copy, copy.order);
  const prior = deviceRecord(p,owner);
  if (prior && (prior.status!==status || prior.quantity!==count)) invalidate(next,[owner]);
  syncRecords(next);
  checkEngineering(next);
  return next;
}

export function previewOrder(p: StudioProject) {
  return checkedOrder(p);
}

// Inspect a single inherited sequence without changing any selection.
// With no sequence, prepare just the vehicle for a new recording.
export function sequenceOrder(p: StudioProject, id = '') {
  return checkedOrder(p, id);
}

export function checkVehicle(p:StudioProject, issues:string[]) {
  if (issues.length) throw Error(issues.join(' · '));
  const power = powerIssues(p);
  if (power.length) throw Error(power.join(' · '));
  const blocked = diagnoseRules(p).find(r=>r.blocking);
  if (blocked) throw Error(blocked.rules.join('、')+' · '+blocked.detail);
}

function checkedOrder(p: StudioProject, only?: string) {
  checkVehicle(p,checkEngineering(p));
  try {
    return compileGraph(p, only);
  } catch (e) {
    if (e instanceof Error && e.message.endsWith(' needs sensor'))
      throw Error(e.message.slice(0,-' needs sensor'.length)+' · 缺少防夹传感器，请重新安装或核对关联');
    throw e;
  }
}

export function deviceRecord(p: StudioProject, id: string) {
  const { buttons, switches, channels, sensors, buzzer } = p.devices;
  const button = buttons.find(b => b.id === id);
  const device = button ?? switches.find(s => s.id === id) ?? channels.find(c => c.id === id) ??
    sensors.find(s => s.id === id) ?? (buzzer.id === id ? buzzer : null);
  if (!device) return;
  const row = p.studio.installations?.find(r => r.owner === id);
  return {
    status: row?.status ?? 'present' as const, quantity: row ? row.quantity : button ? button.quantity : 1,
    label: 'name' in device ? device.name.zh : 'icon' in device ? device.icon : 'door' in device ? '防夹 · ' + device.door : '蜂鸣器',
  };
}
