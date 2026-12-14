// Illustrative longitudinal positions in metres from the nose, shared across views.
export type LayoutId = 'solo-2' | 'solo-3' | 'artic-3' | 'artic-4';

function section(start: number, end: number, wheels: number[], first: number, positions: number[]) {
  const doors = positions.map((x, i) => ({ x, number: first + i, id: `DOOR_${first + i}` }));
  return { start, end, wheels, doors };
}

const front = section(0, 9.5, [2.85, 8.2], 1, [1.14, 6.4]);
export const layouts = [
  { id: 'solo-2', label: '单节两门', sections: [section(0, 11.4, [2.85, 8.85], 1, [1.14, 6.55])] },
  { id: 'solo-3', label: '单节三门', sections: [section(0, 12, [2.85, 8.65], 1, [1.14, 6.1, 10.65])] },
  { id: 'artic-3', label: '两节三门', sections: [front, section(10.6, 18, [15], 3, [12.45])] },
  { id: 'artic-4', label: '两节四门', sections: [front, section(10.6, 18, [15], 3, [12.45, 16.9])] },
] as const;

export type Layout = (typeof layouts)[number];

export function createVehicle(id: LayoutId = 'solo-3') {
  const layout = layouts.find(item => item.id === id)!;
  const doors = layout.sections.flatMap(s => s.doors.map(d => ({ ...d, open: false })));
  return { layout, doors, length: layout.sections.at(-1)!.end };
}

export type Vehicle = ReturnType<typeof createVehicle>;
export type Door = Vehicle['doors'][number];

export function changeLayout(vehicle: Vehicle, id: LayoutId) {
  return id === vehicle.layout.id ? vehicle : createVehicle(id);
}

export function toggleDoor(vehicle: Vehicle, number: number): Vehicle {
  if (!vehicle.doors.some(d => d.number === number)) return vehicle;
  return {
    ...vehicle,
    doors: vehicle.doors.map(d => d.number === number ? { ...d, open: !d.open } : d),
  };
}
