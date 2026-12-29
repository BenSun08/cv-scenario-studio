import { byId, customerSchema, type CustomerButton, type Words } from '@cv/core';
import { checkEngineering, studioSchema, type StudioProject } from './engineering';
import { buttonScenes, suspendUnavailable, type Placement } from './vehicle';
import { deviceRecord, setInstallation } from './orders';
import { newKey, reindexLinks } from './order-records';
import { controlScope, samePoint } from './device-catalog';
import { reconcile } from './impact';

type Switch = StudioProject['devices']['switches'][number];
type Channel = StudioProject['devices']['channels'][number];
type AddButton = { role: 'button'; placement: Placement; name: Words; quantity: number | null } &
  Pick<CustomerButton,'service' | 'symbol'>;
export type AddDevice = AddButton | { role: 'switch'; name: Words; kind: Switch['kind']; doors: string[] } |
  { role: 'obstruction'; door: string } | { role: 'indicator'; icon: Channel['icon'] } | { role: 'buzzer' };

function scoped(p: StudioProject, sw: Switch, ids: string[]) {
  const doors = new Set(ids);
  if (!ids.length || doors.size !== ids.length || ids.some(key => !p.vehicle.doors.some(d => d.id === key)))
    throw Error('请选择有效且不重复的控制门');
  const old = new Set(controlScope(p, sw.id));
  const affected: string[] = [];
  for (const r of p.rules.policies) {
    if (doors.has(r.door) === old.has(r.door)) continue;
    affected.push(r.id);
    if (sw.kind === 'stroller') {
      const previous = r.holds;
      r.holds = r.holds.filter(id => id !== sw.id);
      if (doors.has(r.door)) r.holds.push(sw.id);
      reindexLinks(p, r.id, '/holds', previous, r.holds);
    } else {
      for (const side of ['inside', 'outside'] as const) {
        const source = r[side];
        const previous = source.requires.map(s => s.id);
        if (source.requires.some(s => s.id === sw.id && !s.on)) throw Error('原配置有反向条件，请保留原范围并单独复核');
        source.requires = source.requires.filter(s => s.id !== sw.id);
        if (doors.has(r.door)) source.requires.push({ id: sw.id, on: true });
        reindexLinks(p, r.id, '/' + side + '/requires', previous, source.requires.map(s => s.id));
      }
    }
  }
  return affected;
}

export function setControlScope(p: StudioProject, id: string, doors: string[]) {
  const q = structuredClone(p);
  const affected = scoped(q, byId(q.devices.switches, id), doors);
  return !affected.length ? p : reconcile(p, q, [id, ...affected], '开关作用门组变更，核对门区和预期');
}

// Adding a physical representative creates an independent input with a
// fixed, local default. Existing requests and their feedback are untouched.
function addButton(p: StudioProject, id: string, type: string, spec: AddButton) {
  const { service, symbol, quantity } = spec;
  const name = customerSchema.shape.model.parse(spec.name);
  if (quantity !== null && (!Number.isSafeInteger(quantity) || quantity < 1)) throw Error('实装数量需为正整数或未知');
  const mount = studioSchema.shape.vehicle.shape.mounts.element.parse({ ...spec.placement, id: newKey('mount') });
  const door = byId(p.vehicle.doors, mount.door);
  if (mount.mount === 'leaf' ? !door.leaves.some(l => l.id === mount.leaf) : mount.leaf !== null)
    throw Error('安装点需要有效的门区与依附门扇');
  const outside = mount.mount === 'leaf' || mount.mount === 'body';
  if (service === 'board' && !outside || service === 'alight' && outside)
    throw Error('该功能与安装区或图案不匹配');
  if (p.vehicle.mounts.some(m => samePoint(mount, m))) throw Error('该区域已有重叠设备，请复用或调整位置');
  if (p.devices.buttons.some(b => b.name.zh === name.zh || b.name.en === name.en))
    throw Error('同名按钮已存在，请复用或填写独立名称');
  p.vehicle.mounts.push(mount);
  const group = newKey('request');
  p.devices.buttons.push({ id, type, service, symbol, quantity, name, mountId: mount.id, material: '未填写',
    backlight: { off: 'dark', standby: 'dark', ready: 'green', waiting: 'red', active: 'red' } });
  if (!buttonScenes(p, id).length) throw Error('该门区和功能没有可用场景，请选择其他组合');
  p.rules.inputs.push({ id: newKey('input'), button: id, group });
  p.rules.groups.push({
    id: group, name: { ...name }, requires: [], clear: [door.id], at: 'opening', whenOpenMs: null, onClosing: 'finish',
    operate: service === 'door' ? { door: door.id, source: outside ? 'outside' : 'inside' } : null,
    repeat: { ring: false, retime: false, refresh: false }, linked: [], lights: [], sound: null,
  });
}

export function addDevice(p: StudioProject, spec: AddDevice) {
  const role = spec.role;
  const type = p.devices.types.find(t => t.role === role && t.version === p.manifest.resources)?.id;
  if (!type) throw Error('缺少设备能力或匹配版本 · ' + role);
  if (role === 'buzzer') {
    const id = p.devices.buzzer.id;
    if (deviceRecord(p,id)?.status === 'present') throw Error('驾驶区蜂鸣器已配置，请复用已有设备');
    return { id, project: setInstallation(p, id, 'present', 1) };
  }
  const q = structuredClone(p);
  const id = newKey(role);
  const changed: string[] = [];
  switch (spec.role) {
    case 'button': addButton(q, id, type, spec); break;
    case 'indicator':
      if (spec.icon === 'driver' && q.devices.channels.some(c => c.icon === 'driver'))
        throw Error('司机 STOP 通道唯一，请复用现有通道');
      q.devices.channels.push({ id, type, icon: customerSchema.shape.channels.element.shape.icon.parse(spec.icon) });
      break;
    case 'obstruction': {
      const d = byId(q.vehicle.doors, spec.door);
      if (q.devices.sensors.some(s => s.door === d.id)) throw Error('本门已经配置防夹传感器');
      const policy = q.rules.policies.find(r => r.door === d.id);
      if (!policy) throw Error('请先处理门区关联');
      q.devices.sensors.push({ id, type, door: d.id });
      policy.sensor ??= { before: true, during: true };
      policy.sensorId = id;
      changed.push(policy.id);
      break;
    }
    case 'switch': {
      const sw = { ...customerSchema.shape.switches.element.parse({ id, name: spec.name, kind: spec.kind }), type };
      if (p.devices.switches.some(s => s.name.zh === sw.name.zh || s.name.en === sw.name.en)) throw Error('开关名称重复');
      q.devices.switches.push(sw);
      changed.push(...scoped(q, sw, spec.doors));
    }
  }
  return { id, project: reconcile(p, q, changed, '新增设备，核对受影响的门区与关联配置') };
}

export function reuseDevice(p: StudioProject, id: string, additional: number) {
  const b = byId(p.devices.buttons, id);
  if (deviceRecord(p,id)?.status !== 'present' || b.quantity === null) throw Error('请先核对实装和现有数量');
  if (!Number.isSafeInteger(additional) || additional < 1) throw Error('追加数量应为正整数');
  return setInstallation(p, id, 'present', b.quantity + additional);
}

export function removeDevice(p: StudioProject, id: string) {
  if (p.devices.buzzer.id === id) return setInstallation(p, id, 'absent', null);
  const q = structuredClone(p);
  const { devices, rules } = q;
  const button = devices.buttons.find(b => b.id === id);
  const value = button ?? devices.switches.find(s => s.id === id) ?? devices.sensors.find(s => s.id === id) ??
    devices.channels.find(c => c.id === id);
  if (!value) throw Error('请选择可移除的独立设备');
  const input = rules.inputs.find(i => i.button === id);
  const mount = button && !devices.buttons.some(b => b.id !== id && b.mountId === button.mountId)
    ? q.vehicle.mounts.find(m => m.id === button.mountId) : undefined;
  const retired = new Set([id, input?.id, mount?.id]);
  const texts = q.translations.entries.filter(t => retired.has(t.owner));
  const profile = q.studio.profiles?.find(r => r.owner === id);
  if (profile) {
    retired.add(profile.id);
    q.studio.profiles = q.studio.profiles!.filter(r => r !== profile);
  }
  (q.studio.removed ??= []).push({ id, value, input, mount, texts, profile });
  q.translations.entries = q.translations.entries.filter(t => !retired.has(t.owner));
  if (q.studio.installations) q.studio.installations = q.studio.installations.filter(r => r.owner !== id);
  devices.buttons = devices.buttons.filter(b => b.id !== id);
  devices.channels = devices.channels.filter(c => c.id !== id);
  devices.switches = devices.switches.filter(s => s.id !== id);
  devices.sensors = devices.sensors.filter(s => s.id !== id);
  rules.inputs = rules.inputs.filter(i => i.button !== id);
  q.vehicle.mounts = q.vehicle.mounts.filter(m => m.id !== mount?.id);
  const result = reconcile(p, q, [id, ...suspendUnavailable(q)], '设备移除，保留未决引用并复核关联对象');
  checkEngineering(result);
  return result;
}
