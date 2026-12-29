import { byId, doorClearance, type Customer, type CustomerButton, type ServiceDoor } from '@cv/core';
import { leaves, shape, type Point, type VehicleShape } from './vehicle';

// Geometry inspection can render an incomplete draft without creating a
// simulation, projecting business data or inventing missing relationships.
type DrawDoor = Pick<ServiceDoor, 'id' | 'section' | 'kind' | 'direction'>;
type DrawButton = Pick<CustomerButton, 'id' | 'name' | 'door' | 'mount' | 'height' | 'leaf' | 'u'>;
export type VehicleGeometry = Pick<Customer, 'layout' | 'format' | 'body'> & {
  doors: DrawDoor[]; buttons: DrawButton[];
};

type Station = VehicleShape['openings'][number] & {
  id: string; side: number; mountSide: number; mountLimit: number;
};
export type Bus = Omit<VehicleShape, 'openings'> & { openings: Station[] };
export type Perspective = '3d' | 'cabin' | 'side' | 'top';

export function buildBody(order: VehicleGeometry): Bus {
  const standard = shape(order.layout);
  const sections = standard.sections.map((section, i) => {
    const custom = order.body?.sections[i];
    if (!custom || !order.body) {
      const doors = order.doors.filter(d => d.section === (i ? 'rear' : 'front'));
      // Only the generated preset can adapt its end openings. Explicit
      // stations are validated as supplied and never silently moved.
      return { ...section, doors: section.doors.map(({ x }, k) => {
        const span = doorClearance(doors[k]!.kind, Math.round((section.end - x) * 1000));
        return { x: Math.max(section.start + span.front / 1000 + .03,
          Math.min(x, section.end - span.rear / 1000 - .03)) };
      }) };
    }
    const start = i ? (order.body.sections[0]!.lengthMm + order.body.jointMm) / 1000 : 0;
    return { start, end: start + custom.lengthMm / 1000, wheels: custom.axlesMm.map(x => start + x / 1000),
      doors: custom.stationsMm.map(x => ({ x: start + x / 1000 })) };
  }) as VehicleShape['sections'];
  const openings = sections.flatMap((s, section) => s.doors.map(({ x }) =>
    ({ x, localX: x - s.start, section })))
    .map((p, i) => {
      const door = order.doors[i]!;
      const part = sections[p.section]!;
      const toRear = Math.round((part.end - p.x) * 1000);
      const side = doorClearance(door.kind, toRear).side;
      // Fixed mounts need a 120 mm centre setback for the 111 mm button.
      // Reserve the adjacent opening as well, even when that door is closed.
      let front = p.x - part.start - .12;
      let rear = part.end - p.x - .12;
      for (const { x } of part.doors) {
        if (x < p.x) front = Math.min(front, p.x - x - .61 - .12);
        if (x > p.x) rear = Math.min(rear, x - p.x - .61 - .12);
      }
      const limit = side === 1 ? rear : front;
      const other = side === 1 ? front : rear;
      const reverse = limit < 1.44 && other > limit;
      return { ...p, id: door.id, side, mountSide: reverse ? -side : side, mountLimit: reverse ? other : limit };
    });
  return { sections, openings, length: sections.at(-1)!.end };
}

export function leafPose(bus: Bus, door: DrawDoor, amount: number) {
  const station = byId(bus.openings, door.id);
  const side = door.direction ? door.direction === 'front' ? -1 : 1 : door.kind === 'slide-1' ? station.side : 1;
  return leaves(door.kind, amount, side)
    .map((leaf, i) => ({ ...leaf, x: station.x + leaf.x, id: door.id + '-' + (i + 1) }));
}

export function hardwarePoint(bus: Bus, order: VehicleGeometry, b: DrawButton, amount: number) {
  const station = byId(bus.openings, b.door);
  const base = { id: b.id, section: station.section, y: b.height / 1000 };
  if (b.mount === 'leaf') {
    const leaf = leafPose(bus, byId(order.doors, b.door), amount)[b.leaf! - 1]!;
    const offset = (b.u - .5) * (leaf.width - .17);
    return { ...base, x: leaf.x + offset * Math.cos(leaf.angle) + .095 * Math.sin(leaf.angle),
      z: leaf.z + .095 * Math.cos(leaf.angle) - offset * Math.sin(leaf.angle), angle: leaf.angle };
  }
  const reach = b.mount === 'pole' ? .78 : .89;
  const end = Math.min(station.mountLimit, reach + .55);
  const start = Math.min(reach, Math.max(.61 + .12, end - .55));
  return { ...base, x: station.x + station.mountSide * (start + (end - start) * b.u), angle: 0,
    z: b.mount === 'pole' ? .45 : b.mount === 'wall' ? 1.04 : 1.36 };
}

// The mesh camera and the flat/accessible overlays share this projection.
export function passengerView(view: Perspective, bus: Bus, focus: string | null, yaw: number, zoom: number) {
  const top = view === 'top';
  const flat = view === 'side' || top;
  const pitch = flat ? 0 : view === 'cabin' ? .51 : .225;
  const angle = flat ? 0 : yaw;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const extent = bus.length * ca + 3.2 * Math.abs(sa);
  const width = (focus ? 5.6 : extent + 1.05) / zoom;
  const height = (focus ? 4.25 : 4.15 + (flat ? 0 : Math.abs(sa) * bus.length * sp + 2.2 * sp)) / zoom;
  const x = focus ? byId(bus.openings, focus).x : bus.length / 2;
  const project = (point: Point) => ({
    x: width / 2 + (point.x - x) * ca + point.z * sa,
    y: height / 2 + (top ? point.z : (1.72 - point.y) * cp + (point.z * ca - (point.x - x) * sa) * sp),
  });
  return { width, height, top, x, project, direction: { x: -sa * cp, y: sp, z: ca * cp } };
}
