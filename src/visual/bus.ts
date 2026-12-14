import { Parts } from './geometry';
import type { VehicleLayout, Section } from '../assets/vehicle-layout';

const silver = '#d2dfed', white = '#f8fcff', trim = '#152335', rubber = '#0c111b';
const blue = '#0867c8', sky = '#47d7ff', amber = '#ffb424', steel = '#829ab1';

function wheel(p: Parts, x: number, side: number) {
  const disc = (z: number, r: number, d: number, color: string) =>
    p.disc(x, .54, side * z, r, d, color, r > .55);
  disc(1.267, .655, .048, steel);
  disc(1.28, .607, .045, rubber);
  disc(1.23, .54, .27, '#202633');
  disc(1.366, .47, .012, rubber);
  disc(1.378, .356, .035, white);
  disc(1.4, .307, .02, steel);
  disc(1.418, .173, .04, silver);
  disc(1.445, .105, .04, trim);
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    p.disc(x + .244 * Math.cos(a), .54 + .244 * Math.sin(a), side * 1.415, .038, .018, trim);
    p.disc(x + .132 * Math.cos(a), .54 + .132 * Math.sin(a), side * 1.44, .015, .014, steel);
  }
}

// The passenger-side wall is built between the openings so an open door has real depth.
function wall(p: Parts, from: number, to: number, side: number) {
  const width = to - from, x = (to + from) / 2;
  p.box(x, 1.57, 1.06 * side, width, 2.52, .38, silver, 0, white);
  p.box(x, .48, 1.251 * side, width, .34, .022, '#084286', 0, blue);
  p.box(x, .694, 1.253 * side, width, .043, .022, sky);
  p.box(x, 2.105, 1.253 * side, width, 1.45, .025, rubber);
  if (width < .6) return;
  const panes = Math.ceil(width / 1.62);
  const step = width / panes;
  for (let i = 0; i < panes; i++) {
    const mid = from + (i + .5) * step;
    p.box(mid, 2.11, side * 1.271, step - .077, 1.31, .025, '#132336', .012, '#537894');
    p.box(mid, 2.5, side * 1.288, step - .06, .031, .013, trim);
    p.stripe(mid - step * .16, 2.3, side * 1.287, step * .085, .88, .38, '#405f77');
    p.box(mid, 1.05, side * 1.252, .011, .64, .01, steel);
  }
  if (width > 2) {
    p.stripe(x, 1.04, side * 1.265, width - 1.1, .56, .72, blue);
    p.stripe(x + width / 2 - .4, 1.04, side * 1.267, .12, .56, .72, sky);
  }
  p.box(from + .14, .77, side * 1.271, .147, .063, .022, amber);
}

function cab(p: Parts) {
  p.box(.21, 1.63, 0, .48, 2.71, 2.51, silver, .18, white);
  p.box(.13, 1.98, 0, .37, 1.98, 2.49, rubber, .16);
  p.box(-.048, 1.87, 0, .069, 1.51, 2.26, '#0d1f32', .034, '#61859e');
  p.box(-.053, 2.78, 0, .065, .265, 1.97, '#071322', .032);
  // Small amber destination board made from segments, no web fonts or texture files.
  const sign = ['111 101  111 010', '100 101  101 110', '100 101  101 010', '100 101  101 010', '111 010  111 111'];
  sign.forEach((row, j) => [...row].forEach((bit, i) => {
    if (bit === '1') p.box(-.09, 2.86 - j * .04, (i - 7.5) * .051, .014, .032, .043, amber);
  }));
  p.box(.02, .88, 0, .2, .237, 2.42, trim, .09);
  p.box(.061, .442, 0, .246, .267, 2.44, blue, .091);
  p.box(-.067, .495, 0, .03, .18, .56, '#ffd053', .014);
  for (const s of [-1, 1]) {
    p.box(-.081, .873, .889 * s, .056, .137, .48, '#c6f6ff', .026);
    p.box(-.1, .873, 1.098 * s, .025, .122, .063, amber);
    p.box(-.096, 1.43, .49 * s, .027, .69, .03, rubber, 0, rubber, .17);
    p.box(.065, 2.63, 1.39 * s, .105, .074, .5, trim, .032);
    p.box(-.063, 2.61, 1.595 * s, .35, .076, .087, trim, .034);
    p.box(-.203, 2.37, 1.595 * s, .174, .522, .21, trim, .073);
    p.box(-.12, 2.36, 1.595 * s, .034, .435, .157, steel, .015);
  }
}

// For the overhead asset, omit the roof and expose the aisle. Leave each vestibule clear.
function interior(p: Parts, { start, end, doors }: Section) {
  const mid = (start + end) / 2, width = end - start;
  p.box(mid, .39, 0, width, .16, 2.42, '#7f98ad', .03, '#adc3d1');
  p.box(mid, .48, 0, width, .03, .72, '#678197');
  for (const side of [-1, 1]) {
    p.box(mid, .5, .34 * side, width, .015, .03, white);
    for (let x = start + (start ? .56 : .96); x < end - .42; x += .84) {
      if (side === 1 && doors.some(d => Math.abs(x - d.x) < 1.04)) continue;
      const z = side * .69;
      p.box(x, .87, z, .54, .18, .49, '#152c45', .06, '#3996cf');
      p.box(x + .26, 1.08, z, .13, .6, .5, '#223f72', .055, '#166ebc');
      p.box(x + .26, 1.4, z, .11, .06, .4, '#8cc7ed', .025);
      p.box(x, .99, z - side * .25, .45, .095, .055, trim, .02);
    }
  }
  for (const d of doors) {
    p.box(d.x, .49, .78, 1.32, .03, .84, '#647b8c');
    p.box(d.x, .51, 1, 1.26, .02, .04, amber);
  }
}

export function chassis(layout: VehicleLayout, cutaway = false) {
  const p = new Parts();
  for (const { start, end, wheels, doors } of layout.sections) {
    const width = end - start, x = (start + end) / 2;
    if (cutaway) {
      interior(p, { start, end, wheels, doors });
    } else {
      p.box(x, 1.61, -.18, width, 2.55, 2.16, trim, .1);
      p.box(x, 2.976, 0, width, .32, 2.53, silver, .14, white);
      p.box(x, 2.829, 0, width - .18, .04, 2.55, blue);
      p.box(x + .42, 3.188, 0, 3.74, .29, 1.88, steel, .136, white);
      for (let i = 0; i < 13; i++) {
        p.box(x - .68 + i * .085, 3.335, 0, .043, .015, 1.41, steel);
      }
      p.box(x - 2.32, 3.14, 0, 1, .1, 1.32, silver, .048);
    }
    const first = start === 0 ? .37 : start;
    let left = first;
    for (const door of doors) {
      wall(p, left, door.x - .68, 1);
      left = door.x + .68;
    }
    wall(p, left, end, 1);
    wall(p, first, end, -1);
    for (const s of [-1, 1]) {
      for (const wx of wheels) wheel(p, wx, s);
      if (!cutaway) for (const mx of [start + .42, x, end - .42]) p.box(mx, 2.983, 1.27 * s, .164, .064, .021, amber);
    }
  }
  const rear = layout.sections[1];
  if (rear) {
    const start = layout.sections[0].end, gap = rear.start - start;
    if (cutaway) p.box(start + gap / 2, .39, 0, gap, .16, 2.4, '#576d85');
    else p.box(start + gap / 2, 1.68, 0, gap, 2.66, 2.32, rubber, .08);
    for (let i = 0; i <= 10; i++) {
      const edge = i === 0 || i === 10;
      for (const z of cutaway ? [-1.06, 1.06] : [0]) {
        p.box(start + gap * i / 10, 1.68, z, edge ? .104 : .068, 2.84, cutaway ? .41 : 2.53,
          edge ? steel : '#465264', .032, edge ? silver : '#8391a2');
      }
    }
  }
  cab(p);
  const end = layout.sections.at(-1)!.end;
  p.box(end, 1.65, 0, .1, 2.71, 2.48, silver, .05);
  p.box(end + .055, 2.107, 0, .05, 1.39, 2.33, trim, .024, '#435c72');
  for (const s of [-1, 1]) p.box(end + .05, .935, s * 1.1, .056, .61, .146, '#fd4044', .028);
  for (let i = 0; i < 6; i++) p.box(end + .055, .666 + .082 * i, 0, .03, .043, 1.58, trim);
  return p.build();
}

export function doorway(open: boolean, cutaway = false) {
  const p = new Parts();
  if (!cutaway) p.box(0, 1.56, .908, 1.36, 2.52, .025, '#0b1420', 0, '#33485a');
  if (open && !cutaway) {
    p.box(0, 2.04, .929, 1.21, .99, .023, '#273c50', 0, '#7893a4');
    p.box(0, 2.31, .95, 1.2, .042, .035, trim);
    p.box(0, .654, .963, 1.18, .356, .096, '#253548');
    p.box(0, .567, 1.038, 1.1, .044, .12, '#708495');
    p.box(0, 2.571, 1.102, 1.01, .041, .044, amber);
  }
  p.box(0, .382, 1.105, 1.36, .15, .44, steel);
  p.box(0, .446, 1.332, 1.34, .053, .022, amber);
  if (!cutaway) p.box(0, 2.745, 1.25, 1.36, .156, .121, trim);
  if (!cutaway) p.box(0, 2.733, 1.318, 1.18, .042, .019, open ? amber : sky);
  for (const s of [-1, 1]) {
    p.box(s * .648, 1.51, 1.24, .071, 2.4, .124, rubber);
    p.box(s * .48, 1.58, 1.043, .039, 2.25, .039, amber);
    const x = s * (open ? .571 : .308), w = open ? .105 : .615;
    p.box(x, 1.546, 1.257, w, 2.255, open ? .265 : .11, trim, .027);
    if (cutaway) {
      p.box(x, 2.69, 1.28, w, .1, .18, open ? amber : blue, .03, open ? amber : sky);
    }
    if (open) {
      p.box(s * .51, 1.533, 1.38, .042, 2.189, .034, amber);
      if (!cutaway) p.box(s * .306, 1.253, .98, .331, .754, .068, '#114277', .029, blue);
      if (!cutaway) p.box(s * .3, .858, 1.01, .35, .104, .163, steel, .036);
    } else {
      p.box(x, 1.607, 1.32, .501, 1.88, .023, '#182c42', .011, '#547891');
      p.box(x, 1.316, 1.341, .566, .056, .016, trim);
      p.box(s * .076, 1.535, 1.346, .025, .334, .03, silver);
    }
  }
  return p.build();
}
