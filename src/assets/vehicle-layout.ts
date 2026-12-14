// Longitudinal coordinates in illustrative metres from the front of the bus.
export type LayoutId = 'solo-2' | 'solo-3' | 'artic-3' | 'artic-4';
export type DoorId = 'DOOR_1' | 'DOOR_2' | 'DOOR_3' | 'DOOR_4';
export type DoorState = 'CLOSED' | 'OPEN';
export type DoorStates = Readonly<Partial<Record<DoorId, DoorState>>>;
export type View = 'side' | 'top';

export interface Section {
  readonly start: number;
  readonly end: number;
  readonly wheels: readonly number[];
  readonly doors: readonly { readonly x: number; readonly number: number; readonly id: DoorId }[];
}

export interface RasterSheet {
  readonly file: string;
  readonly width: number;
  readonly height: number;
  readonly cropHeight: number;
  readonly doors: readonly {
    readonly id: DoorId;
    readonly anchorX: number;
    readonly anchorY: number;
    readonly mask: Readonly<{ left: number; top: number; right: number; bottom: number }>;
  }[];
}

export interface VehicleLayout {
  readonly layoutId: LayoutId;
  readonly displayName: string;
  readonly sections: readonly [Section, ...Section[]];
  readonly initialDoorStates: DoorStates;
  readonly views: Readonly<Record<View, RasterSheet>>;
}

function section(start: number, end: number, wheels: number[], first: number, positions: number[]): Section {
  const doors = positions.map((x, i) => ({ x, number: first + i, id: `DOOR_${first + i}` as DoorId }));
  return { start, end, wheels, doors };
}

// Orthographic camera, 0.5 m margin at each end. Closed above, open below.
// Masks include a few pixels of identical trim to avoid clipping antialiased edges.
export const pixelsPerMetre = 120;
export function registration(id: LayoutId, sections: VehicleLayout['sections'], view: View): RasterSheet {
  const span = sections.at(-1)!.end + 1;
  const cropHeight = (view === 'side' ? 4 : 4.4) * pixelsPerMetre;
  return {
    file: `${id}-${view}.png`, width: Math.round(span * pixelsPerMetre), height: 2 * cropHeight, cropHeight,
    doors: sections.flatMap(s => s.doors.map(({ x, id }) => ({
      id, anchorX: (x + .5) / span, anchorY: view === 'side' ? .08 : .91,
      mask: {
        left: (x + .5 - .72) / span, right: (x + .5 + .72) / span,
        top: view === 'side' ? .14 : .43, bottom: .96,
      },
    }))),
  };
}

function layout(layoutId: LayoutId, displayName: string, ...sections: [Section, ...Section[]]): VehicleLayout {
  return {
    layoutId, displayName, sections,
    initialDoorStates: Object.fromEntries(sections.flatMap(s => s.doors.map(d => [d.id, 'CLOSED']))),
    views: { side: registration(layoutId, sections, 'side'), top: registration(layoutId, sections, 'top') },
  };
}

const front = section(0, 9.5, [2.85, 8.2], 1, [1.14, 6.4]);
export const layouts: readonly VehicleLayout[] = [
  layout('solo-2', '单节两门', section(0, 11.4, [2.85, 8.85], 1, [1.14, 6.55])),
  layout('solo-3', '单节三门', section(0, 12, [2.85, 8.65], 1, [1.14, 6.1, 10.65])),
  layout('artic-3', '两节三门', front, section(10.6, 18, [15], 3, [12.45])),
  layout('artic-4', '两节四门', front, section(10.6, 18, [15], 3, [12.45, 16.9])),
];
