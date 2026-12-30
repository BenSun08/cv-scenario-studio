import { representativeKeys } from './representatives';
import { byId, customerSchema, supportedScenes, validateBody, type Customer, type ServiceDoor } from '@cv/core';
import { studioSchema, type ResourceReference, type StudioProject } from './engineering';
import { createOrder, installation, modelName } from './orders';
import { newKey } from './order-records';
import { samePoint } from './device-catalog';
import { reconcile } from './impact';

type Layout = Customer['layout'];
export type VehicleBody = NonNullable<Customer['body']>;
export type Mount = StudioProject['vehicle']['mounts'][number];
export type Placement = Omit<Mount,'id'>;
export type DoorMap = { from: string; to: number };
export type DoorDirection = 'auto' | NonNullable<ServiceDoor['direction']>;

function refreshModel(p: StudioProject) {
  const label = p.translations.entries.find(t => t.owner === p.order.id);
  if (!label?.parameter) return;
  const { jointMm, sections } = p.vehicle.body;
  const length = (jointMm + sections.reduce((n, s) => n + s.lengthMm, 0)) / 1000;
  const base = label.override ?? p.order.model;
  label.reviewed = { zh: base.zh.replaceAll('{length}', String(length)), en: base.en.replaceAll('{length}', String(length)) };
}

export function configureBody(p: StudioProject, input: VehicleBody) {
  const body = customerSchema.shape.body.unwrap().parse(input);
  const copy = structuredClone(p);
  copy.vehicle.body = body;
  validateBody(copy.vehicle);
  refreshModel(copy);
  const ids = body.sections.filter((s, i) => JSON.stringify(p.vehicle.body.sections[i]) !== JSON.stringify(s)).map(s => s.id);
  if (body.sections[1] && (p.vehicle.body.jointMm !== body.jointMm ||
      p.vehicle.body.sections[0]!.lengthMm !== body.sections[0]!.lengthMm)) ids.push('rear');
  return reconcile(p, copy, [p.vehicle.id, ...ids], '车身尺寸或门位已改变，核对位置与预期');
}

export function changeDoor(p: StudioProject, id: string, kind: ServiceDoor['kind'], direction: DoorDirection,
  available: ResourceReference[] = p.assets.references) {
  const copy = structuredClone(p);
  const door = byId(copy.vehicle.doors, id);
  door.kind = customerSchema.shape.doors.element.shape.kind.parse(kind);
  if (direction === 'auto') delete door.direction;
  else {
    door.direction = customerSchema.shape.doors.element.shape.direction.unwrap().parse(direction);
    const pin = byId(available, 'extension-panels-4');
    if (!copy.assets.references.some(r => r.id === pin.id)) copy.assets.references.push({ ...pin });
  }
  const leaves = door.leaves;
  const removed = leaves.slice(Number(kind.at(-1)));
  door.leaves = kind.endsWith('1') ? [leaves[0]!] : [leaves[0]!, leaves[1] ?? { id: newKey('leaf') }];
  validateBody(copy.vehicle);
  return reconcile(p, copy, [id, ...removed.map(leaf => leaf.id)], '门型或方向变更，核对门扇与关联配置');
}

export function buttonScenes(p: StudioProject, id: string) {
  const b = p.devices.buttons.find(b => b.id === id);
  const m = b && p.vehicle.mounts.find(m => m.id === b.mountId);
  if (!m || !b || !p.vehicle.doors.some(d => d.id === m.door)) return [];
  return supportedScenes(p.vehicle.doors, { ...b, door: m.door, mount: m.mount });
}

export function suspendUnavailable(p: StudioProject) {
  const affected: string[] = [];
  p.scenarios.scenes = p.scenarios.scenes.filter(s => {
    if (s.buttons.every(id => buttonScenes(p, id).includes(s.id))) return true;
    (p.studio.inactiveScenes ??= []).push(s);
    affected.push(s.id);
    return false;
  });
  return affected;
}

// A compatible location alone must not silently enable an intentionally
// disabled scene. Offer its original representatives as one reviewed edit.
export function restorableScenes(p: StudioProject) {
  const keys = representativeKeys(p);
  const missing = new Set(p.sources.pending.map(r => r.owner));
  return (p.studio.inactiveScenes ?? []).filter(scene => {
    const groups = new Set<string>();
    return scene.buttons.length > 0 && scene.buttons.every(id => {
      const b = p.devices.buttons.find(x => x.id === id);
      const binding = p.rules.inputs.find(x => x.button === id);
      if (!b || !binding || groups.has(keys.get(id)!) || installation(p, id) !== 'present' ||
          missing.has(id) || missing.has(b.mountId) || missing.has(binding.id)) return false;
      groups.add(keys.get(id)!);
      return buttonScenes(p, id).includes(scene.id);
    });
  });
}

export function restoreScene(p: StudioProject, id: string) {
  if (!restorableScenes(p).some(s => s.id === id)) throw Error('请先核对原代表设备与安装点');
  const copy = structuredClone(p);
  const disabled = copy.studio.inactiveScenes!;
  copy.scenarios.scenes.push(byId(disabled, id));
  copy.studio.inactiveScenes = disabled.filter(s => s.id !== id);
  return reconcile(p, copy, [id], '已恢复场景，核对原代表位置及关联流程与预期');
}

export function moveMount(p: StudioProject, id: string, where: Placement) {
  const copy = structuredClone(p);
  const mount = byId(copy.vehicle.mounts, id);
  const input = studioSchema.shape.vehicle.shape.mounts.element.parse({ ...where, id });
  const door = byId(copy.vehicle.doors, input.door);
  if (input.mount === 'leaf' ? !door.leaves.some(l => l.id === input.leaf) : input.leaf !== null)
    throw Error('请选择所属门口的有效门扇');
  if (copy.vehicle.mounts.some(m => m.id !== id && samePoint(m, input) && !samePoint(m, mount)))
    throw Error('安装位置与已有设备重叠，请调整挂点或复用同一实体');
  Object.assign(mount, input);
  for (const b of copy.devices.buttons.filter(b => b.mountId === id)) {
    const outside = input.mount === 'leaf' || input.mount === 'body';
    if (b.service === 'board' && !outside || b.service === 'alight' && outside) throw Error('设备不支持此安装区域');
    if (b.service === 'door') {
      const binding = copy.rules.inputs.find(row => row.button === b.id)!;
      const group = byId(copy.rules.groups, binding.group);
      if (group.operate && (group.operate.door !== input.door ||
          group.operate.source !== (outside ? 'outside' : 'inside'))) {
        if (copy.rules.inputs.filter(r => r.group === group.id).length > 1) throw Error('共享门控设备需一起核对位置');
        group.operate = { door: input.door, source: outside ? 'outside' : 'inside' };
      }
    }
  }
  return reconcile(p, copy, [id, ...suspendUnavailable(copy)], '安装位置已变更，核对场景与操作范围');
}

function role(n: number, count: number): 'entry' | 'middle' | 'rear' { return n === 0 ? 'entry' : n === count - 1 ? 'rear' : 'middle'; }
export function doorPositions(vehicle: StudioProject['vehicle']) {
  const { body, doors } = vehicle;
  const start = body.sections[0]!.lengthMm + body.jointMm;
  const length = body.sections[1] ? start + body.sections[1].lengthMm : start;
  return doors.map((d, index) => {
    const section = byId(body.sections, d.section);
    const localIndex = doors.slice(0,index).filter(o => o.section === d.section).length;
    const positionMm = section.stationsMm[localIndex]!;
    const fraction = (positionMm + (d.section === 'rear' ? start : 0)) / length;
    return { id: d.id, section: d.section, role: role(index, doors.length), positionMm, fraction, index };
  });
}

export function mapDoors(p: StudioProject, target: Layout) {
  const next = createOrder({ layout: target, number: 'MODEL', language: 'zh' }, p.assets.references);
  const slots = doorPositions(next.vehicle);
  return doorPositions(p.vehicle).map(d => {
    const ranked = slots.filter(s => s.role === d.role && s.section === d.section)
      .map(s => ({ to: s.index, distance: Math.abs(s.fraction - d.fraction) })).sort((a, b) => a.distance - b.distance);
    const best = ranked[0];
    const suggested = best?.to ?? null;
    return { ...d, from: d.id, suggested, reason: suggested === null ? '车厢或门角色不匹配' : '同车厢与角色中位置最接近' };
  });
}

export function changeLayout(p: StudioProject, target: Layout, mapping: DoorMap[]) {
  const model = createOrder({ layout: target, number: 'MODEL', language: 'zh' }, p.assets.references);
  const template = model.vehicle;
  const old = doorPositions(p.vehicle);
  const mapped = new Set(mapping.map(m => m.from));
  if (mapped.size !== mapping.length || new Set(mapping.map(m => m.to)).size !== mapping.length ||
    mapping.some(m => !Number.isInteger(m.to) || !template.doors[m.to] || !old.some(d => d.id === m.from)))
    throw Error('每个原门和目标门只能关联一次');
  const copy = structuredClone(p);
  const vehicle = copy.vehicle;
  const previous = vehicle.doors;
  const roots = [vehicle.id, ...previous.map(d => d.id)];
  for (const door of previous) if (!mapped.has(door.id)) {
    const positionMm = byId(old, door.id).positionMm;
    (copy.studio.formerDoors ??= []).push({ door, positionMm, layout: vehicle.layout });
    roots.push(...door.leaves.map(l => l.id));
  }
  vehicle.layout = target;
  vehicle.body = template.body;
  vehicle.doors = template.doors.map((slot, i) => {
    const link = mapping.find(m => m.to === i);
    if (link) return { ...byId(previous, link.from), section: slot.section };
    const id = newKey('door');
    const neutral = () => ({ requires: [], memory: 0, close: null, renew: false });
    copy.rules.policies.push({ id: newKey('policy'), door: id, openingMs: 2000, closingMs: 3000,
      sensorId: null, sensor: null, holds: [], takeover: [], manual: neutral(), inside: neutral(), outside: neutral() });
    return { ...slot, id, leaves: slot.leaves.map(() => ({ id: newKey('leaf') })) };
  });
  validateBody(vehicle);
  // Old scene data remains on the engineering side. Flows referencing a
  // disabled scene retain the exact scene ID, so checks can locate it.
  roots.push(...suspendUnavailable(copy));
  copy.order.model = model.order.model;
  const text = copy.translations.entries.find(t => t.owner === copy.order.id);
  if (text && !text.override) {
    text.parameter = { owner: 'vehicle', token: 'length', unit: 'm' };
    refreshModel(copy);
  }
  return reconcile(p, copy, roots, '车型变更为 ' + modelName(copy) + '，核对原门与新门的关联');
}
