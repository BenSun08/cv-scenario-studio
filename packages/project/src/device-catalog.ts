import { byId, type CustomerButton } from '@cv/core';
import type { StudioProject } from './engineering';
import { deviceRecord } from './orders';
import type { Mount, Placement } from './vehicle';

export type DeviceRole = 'power' | 'door' | 'button' | 'switch' | 'obstruction' | 'indicator' | 'driver' | 'buzzer';
export type Identifier = {
  id: string; label: string; role: DeviceRole; function: string;
  status: 'present' | 'absent' | 'unknown'; quantity: number | null; doors: string[];
  side?: 'outside' | 'inside'; mount?: CustomerButton['mount'];
};
export const deviceRoles: Record<DeviceRole, string> = {
  power: '整车电源', door: '车门', button: '按钮', switch: '车辆开关',
  obstruction: '防夹传感器', indicator: '仪表通道', driver: '司机 STOP', buzzer: '蜂鸣器',
};
export const signalNames = {
  bell: '下车提示', chair: '轮椅', stroller: '婴儿车', cane: '优先区', driver: '司机 STOP',
};
export const serviceNames = { alight: '下车请求', board: '上车请求', door: '自助开门' };

export function controlScope(p: StudioProject, id: string) {
  const sw = byId(p.devices.switches, id);
  return p.rules.policies.filter(r => sw.kind === 'stroller' ? r.holds.includes(id) :
    [r.inside, r.outside].some(input => input.requires.some(x => x.id === id))).map(r => r.door);
}

export function deviceCatalog(p: StudioProject) {
  const { vehicle, devices } = p;
  const doors = vehicle.doors.map(d => d.id);
  const fixed = { quantity: 1, status: 'present' } as const;
  const rows: Identifier[] = [{ ...fixed, id: vehicle.id, label: '整车电源', role: 'power', function: '订单初始电源', doors }];
  vehicle.doors.forEach((d, i) => rows.push({ ...fixed, id: d.id, label: (i + 1) + ' 号门', role: 'door',
    function: d.section === 'front' ? '前厢' : '后厢', doors: [d.id] }));
  const points = new Map(vehicle.mounts.map(m => [m.id, m]));
  for (const b of devices.buttons) {
    const m = points.get(b.mountId);
    rows.push({ ...deviceRecord(p, b.id)!, id: b.id, role: 'button', function: serviceNames[b.service],
      doors: m ? [m.door] : [], ...m ? { mount: m.mount,
        side: m.mount === 'body' || m.mount === 'leaf' ? 'outside' as const : 'inside' as const } : {} });
  }
  for (const s of devices.switches) rows.push({ ...deviceRecord(p, s.id)!, id: s.id, role: 'switch',
    function: s.kind === 'enable' ? '自助开门使能' : '婴儿车保持', doors: controlScope(p, s.id) });
  for (const s of devices.sensors) rows.push({ ...deviceRecord(p, s.id)!, id: s.id, role: 'obstruction',
    label: '防夹 · ' + (doors.indexOf(s.door) < 0 ? '原门 ' + s.door : (doors.indexOf(s.door) + 1) + ' 号门'),
    function: '障碍输入', doors: [s.door] });
  for (const c of devices.channels) rows.push({ ...deviceRecord(p, c.id)!, id: c.id,
    label: signalNames[c.icon], role: c.icon === 'driver' ? 'driver' : 'indicator', function: '灯光输出', doors: [] });
  const buzzer = devices.buzzer.id;
  rows.push({ ...deviceRecord(p, buzzer)!, id: buzzer, role: 'buzzer', function: '驾驶区提示音', doors: [] });
  return rows;
}

export function mountingPreset(p: StudioProject, door: string, mount: Placement['mount']): Placement {
  const anchor = byId(p.vehicle.doors, door);
  return { door, mount, leaf: mount === 'leaf' ? anchor.leaves[0]!.id : null,
    height: mount === 'wall' ? 1140 : 1220, u: mount === 'pole' ? .16 : .56 };
}

export function samePoint(a: Placement, b: Placement) {
  return a.door === b.door && a.mount === b.mount && a.leaf === b.leaf &&
    Math.abs(a.u - b.u) < .1 && Math.abs(a.height - b.height) < 65;
}

// The recommendation is editable. Never move existing equipment to make room.
export function availablePoint(p: StudioProject, door: string, mount: Placement['mount'], editing?: Mount) {
  const base = mountingPreset(p, door, mount);
  if (mount === 'leaf' && editing?.leaf && byId(p.vehicle.doors, door).leaves.some(l => l.id === editing.leaf)) {
    base.leaf = editing.leaf;
  }
  for (const height of [base.height, 1020, 1410, 880, 1600]) {
    for (const u of [base.u, .24, .76, .42, .9]) {
      const v = { ...base, u, height };
      if (!p.vehicle.mounts.some(m => m.id !== editing?.id && samePoint(v, m))) return v;
    }
  }
}
