import { layouts, type LayoutId } from '../assets/vehicle-layout';
export { layouts, type LayoutId, type VehicleLayout as Layout } from '../assets/vehicle-layout';

export function createVehicle(id: LayoutId = 'solo-3') {
  const layout = layouts.find(item => item.layoutId === id)!;
  const doors = layout.sections.flatMap(s => s.doors.map(d => ({ ...d, open: false })));
  return { layout, doors, length: layout.sections.at(-1)!.end };
}

export type Vehicle = ReturnType<typeof createVehicle>;
export type Door = Vehicle['doors'][number];

export function changeLayout(vehicle: Vehicle, id: LayoutId) {
  return id === vehicle.layout.layoutId ? vehicle : createVehicle(id);
}

export function toggleDoor(vehicle: Vehicle, number: number): Vehicle {
  if (!vehicle.doors.some(d => d.number === number)) return vehicle;
  return {
    ...vehicle,
    doors: vehicle.doors.map(d => d.number === number ? { ...d, open: !d.open } : d),
  };
}
