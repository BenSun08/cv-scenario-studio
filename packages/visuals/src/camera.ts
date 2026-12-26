import type { Point, View } from './vehicle';

export function viewBox(view: View, length: number, focus: number, yaw: number) {
  const close = view === 'detail';
  const three = view === '3d';
  const top = view === 'top';
  const x = close ? focus : length / 2;
  const width = close ? 5.6 : length + 1.7;
  const height = close ? 4.35 : three ? 5.45 : 4.7;
  const pitch = three ? .255 : 0;
  const angle = three ? yaw : 0;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const project = (p: Point) => ({
    x: width / 2 + (p.x - x) * ca + p.z * sa,
    y: height / 2 + (top ? p.z : (1.72 - p.y) * cp + (p.z * ca - (p.x - x) * sa) * sp),
  });
  return { width, height, x, top, project,
    direction: { x: -sa * cp, y: sp, z: ca * cp } };
}
export type Camera = ReturnType<typeof viewBox>;
