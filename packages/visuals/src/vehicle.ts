import type { Button, Door, Order } from '@cv/core';

// Dimensions in illustrative metres. Front at x = 0, passenger side at +z.
// The four station sets follow the studio-owned M1 registration. Stable
// order IDs are bound by door sequence, never by picking a mesh name.
type Section = { start: number; end: number; wheels: number[]; doors: { x: number }[] };
type Station = { x: number; localX: number; section: number };
const section = (start: number, end: number, wheels: number[], positions: number[]): Section =>
  ({ start, end, wheels, doors: positions.map(x => ({ x })) });
const front = section(0, 9.5, [2.85, 8.2], [1.14, 6.4]);
const layouts: Record<Order['layout'], [Section, ...Section[]]> = {
  'solo-2': [section(0, 11.4, [2.85, 8.85], [1.14, 6.55])],
  'solo-3': [section(0, 12, [2.85, 8.65], [1.14, 6.1, 10.65])],
  'artic-3': [front, section(10.6, 18, [15], [12.45])],
  'artic-4': [front, section(10.6, 18, [15], [12.45, 16.9])],
};

export function shape(layout: Order['layout']) {
  const sections = layouts[layout];
  const openings: Station[] = sections.flatMap((s, section) =>
    s.doors.map(({ x }) => ({ x, section, localX: x - s.start })));
  return { sections, openings, length: sections.at(-1)!.end };
}

export type VehicleShape = ReturnType<typeof shape>;
export type Leaf = { x: number; z: number; width: number; angle: number };
export type Point = { x: number; y: number; z: number };
export type View = '3d' | 'side' | 'top' | 'detail';

export function leaves(kind: Door['kind'], amount: number, singleSide = 1): Leaf[] {
  const t = Math.max(0, Math.min(1, amount));
  const signs = kind.endsWith('2') ? [-1, 1] : [singleSide];
  const width = 1.22 / signs.length;
  return signs.map(side => {
    const hinge = .61 * side;
    const half = width * side / 2;
    if (kind.startsWith('slide')) {
      // Clear the outside wall before the longitudinal travel.
      return { x: hinge - half + width * side * Math.max(0, (t - .2) / .8),
        z: 1.26 + .19 * Math.min(1, t * 5), angle: 0, width };
    }
    const angle = -side * Math.PI / 2 * t;
    return { x: hinge - half * Math.cos(angle), z: 1.26 + half * Math.sin(angle), angle, width };
  });
}

export function anchor(door: Door, button: Button, amount: number): Point {
  if (button.doorId !== door.id) throw new Error('Button belongs to another door');
  if (button.mount === 'body') return { x: .88, y: 1.19, z: 1.32 };
  const leaf = leaves(door.kind, amount)[0]!;
  return { x: leaf.x + .09 * Math.sin(leaf.angle), y: 1.3, z: leaf.z + .09 * Math.cos(leaf.angle) };
}
