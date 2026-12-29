import { installation, type StudioProject } from '@cv/project';
import type { VehicleGeometry } from '@cv/visuals';

export function inspectGeometry(p: StudioProject): VehicleGeometry {
  const { layout, body, doors, mounts } = p.vehicle;
  const buttons: VehicleGeometry['buttons'] = [];
  for (const b of p.devices.buttons) {
    const m = mounts.find(m => m.id === b.mountId);
    const d = m && doors.find(d => d.id === m.door);
    if (!m || !d || ['absent', 'unknown'].includes(installation(p, b.id))) continue;
    const leaf = m.leaf ? 1 + d.leaves.findIndex(l => l.id === m.leaf) : null;
    if (leaf === 0) continue;
    buttons.push({ id: b.id, name: b.name, door: m.door, mount: m.mount, leaf, u: m.u, height: m.height });
  }
  return { format: p.manifest.customer, layout, body, doors, buttons };
}

export const mechanisms = { 'swing-1': '单扇内摆', 'swing-2': '双扇内摆', 'slide-1': '单扇塞拉', 'slide-2': '双扇塞拉' };
export const areas = { pole: '车内扶手', wall: '侧墙嵌装', body: '车外车身', leaf: '车外门板' };
export const section = (s: string) => s === 'front' ? '前厢' : '后厢';
export const gate = (i: number) => (i + 1) + ' 号门';
export const lengthM = (p: StudioProject) => (p.vehicle.body.jointMm +
  p.vehicle.body.sections.reduce((sum, s) => sum + s.lengthMm, 0)) / 1000;

export function geometryError(e: unknown) {
  const msg = String(e);
  if (msg.includes('overlap or boundary')) return '门位或车轴重叠、越界或顺序有误。请核对分段内的中心距离。' + msg;
  if (msg.includes('sliding clearance')) return '门板滑动空间不足，请调整方向或门位。' + msg;
  if (msg.includes('jointMm')) return '铰接段长度需为 400–2200 mm。';
  if (msg.includes('lengthMm')) return '每节车厢长度需为 5000–16000 mm。';
  if (msg.includes('height') || msg.includes('"u"')) return '安装点越界。横向位置 0–100%，高度 600–2000 mm。';
  return msg.slice(0, 320);
}
