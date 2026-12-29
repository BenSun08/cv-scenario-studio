import { byId, doorClearance, type Customer, type CustomerButton, type ServiceDoor } from '@cv/core';
import { leaves, shape, type Point, type VehicleShape } from './vehicle';

type Station = VehicleShape['openings'][number] & { id: string; side: number };
export type Bus = Omit<VehicleShape, 'openings'> & { openings: Station[] };
export type Perspective = '3d' | 'cabin' | 'side' | 'top';

export function buildBody(order: Customer): Bus {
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
      const toRear = Math.round((sections[p.section]!.end - p.x) * 1000);
      return { ...p, id: door.id, side: doorClearance(door.kind, toRear).side };
    });
  return { sections, openings, length: sections.at(-1)!.end };
}

export function leafPose(bus: Bus, door: ServiceDoor, amount: number) {
  const station = byId(bus.openings, door.id);
  return leaves(door.kind, amount, door.kind === 'slide-1' ? station.side : 1)
    .map((leaf, i) => ({ ...leaf, x: station.x + leaf.x, id: door.id + '-' + (i + 1) }));
}

export function hardwarePoint(bus: Bus, order: Customer, b: CustomerButton, amount: number) {
  const station = byId(bus.openings, b.door);
  const base = { id: b.id, section: station.section, y: b.height / 1000 };
  if (b.mount === 'leaf') {
    const leaf = leafPose(bus, byId(order.doors, b.door), amount)[b.leaf! - 1]!;
    const offset = (b.u - .5) * (leaf.width - .17);
    return { ...base, x: leaf.x + offset * Math.cos(leaf.angle) + .095 * Math.sin(leaf.angle),
      z: leaf.z + .095 * Math.cos(leaf.angle) - offset * Math.sin(leaf.angle), angle: leaf.angle };
  }
  const side = station.side;
  const reach = b.mount === 'pole' ? .78 : .89;
  return { ...base, x: station.x + side * (reach + .55 * b.u), angle: 0,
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
