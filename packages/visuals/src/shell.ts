import {
  BoxGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, MeshLambertMaterial,
  Quaternion, Vector3, type BufferGeometry,
} from 'three';
import type { VehicleShape } from './vehicle';

// Batch the static shell and each moving leaf independently. No external
// textures. The neutral silver and blue livery follows the project's A1 bus.
const ink = '#102438', trim = '#203c54', silver = '#ccdae6', white = '#f8fdff';
const blue = '#086dc6', cyan = '#4bd2fc', amber = '#ffb22b';
type Primitive = { transform: Matrix4; tint: Color };

class Paint {
  private boxes: Primitive[] = [];
  private circles: Primitive[] = [];

  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, tilt = 0) {
    this.boxes.push({
      transform: new Matrix4().compose(new Vector3(x, y, z),
        new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), tilt), new Vector3(w, h, d)),
      tint: new Color(color),
    });
  }

  disc(x: number, y: number, z: number, r: number, d: number, color: string) {
    this.circles.push({
      transform: new Matrix4().makeRotationX(Math.PI / 2).scale(new Vector3(r, d, r)).setPosition(x, y, z),
      tint: new Color(color),
    });
  }

  group(material: MeshLambertMaterial) {
    const group = new Group();
    function add(items: Primitive[], geometry: BufferGeometry) {
      const mesh = new InstancedMesh(geometry, material, items.length);
      items.forEach(({ transform, tint }, i) => {
        mesh.setMatrixAt(i, transform);
        mesh.setColorAt(i, tint);
      });
      group.add(mesh);
    }
    add(this.boxes, new BoxGeometry());
    if (this.circles.length) add(this.circles, new CylinderGeometry(1, 1, 1, 40));
    return group;
  }
}

function glazing(p: Paint, from: number, to: number) {
  const n = Math.ceil((to - from) / 1.5);
  const span = (to - from) / n;
  p.box((from + to) / 2, 1.55, 1.16, to - from, 2.44, .21, silver);
  p.box((from + to) / 2, .64, 1.28, to - from, .58, .04, blue);
  p.box((from + to) / 2, .97, 1.28, to - from, .036, .04, cyan);
  p.box((from + to) / 2, 2.1, 1.28, to - from, 1.43, .04, ink);
  if (span <= .18) return;
  for (let i = 0; i < n; i++) {
    const x = from + (i + .5) * span;
    p.box(x, 2.1, 1.31, span - .085, 1.29, .02, trim);
    p.box(x, 2.49, 1.326, span - .085, .48, .02, '#3a5b75');
    p.box(x, 2.5, 1.339, span - .085, .033, .014, ink);
    if (span > .78) {
      p.box(x - .2, 2.1, 1.334, .1, 1.31, .008, '#426480', -.38);
      p.box(x - .02, 2.1, 1.334, .04, 1.31, .008, '#426480', -.38);
    }
    p.box(x, 1.15, 1.28, .011, .4, .04, '#87a5bd');
  }
}

function wheel(p: Paint, x: number) {
  const disc = (z: number, radius: number, color: string, depth = .025) =>
    p.disc(x, .55, z, radius, depth, color);
  disc(1.32, .55, '#14202e', .27);
  disc(1.46, .45, '#081424');
  disc(1.48, .36, '#dceaf2');
  disc(1.5, .296, '#8297af');
  disc(1.52, .15, silver);
  disc(1.54, .086, ink);
  for (let i = 0; i < 10; i++) {
    const a = Math.PI * i / 5;
    p.disc(x + .238 * Math.sin(a), .55 + .238 * Math.cos(a), 1.528, .043, .03, ink);
  }
  disc(-1.12, .55, ink, .27);
}

export function shell(bus: VehicleShape, material: MeshLambertMaterial) {
  const p = new Paint();
  for (const { start, end, wheels, doors } of bus.sections) {
    const x = (start + end) / 2, span = end - start;
    p.box(x, 1.64, -.31, span, 2.63, 1.87, ink);
    p.box(x, 2.89, 0, span, .25, 2.58, silver);
    p.box(x, 3.035, 0, span - .17, .08, 2.46, white);
    p.box(x, 2.86, 1.297, span, .06, .02, blue);
    p.box(x - .35, 3.14, 0, 3.2, .18, 1.9, white);
    for (let i = 0; i < 13; i++) p.box(x - 1.67 + .1 * i, 3.234, 0, .049, .014, 1.5, '#9bafc2');
    p.box(x + 2.1, 3.12, 0, 1.03, .1, 1.3, '#e0eef7');
    for (const at of [start + .25, x, end - .25]) p.box(at, 2.95, 1.3, .16, .049, .022, amber);
    let cursor = start;
    for (const { x: at } of doors) {
      glazing(p, cursor, at - .67);
      cursor = at + .67;
      p.box(at, .41, .93, 1.34, .15, .83, '#788da2');
      p.box(at, .47, 1.347, 1.33, .054, .03, amber);
      p.box(at, 2.7, 1.23, 1.34, .12, .13, ink);
      for (const side of [-1, 1]) {
        p.box(at + side * .64, 1.55, 1.25, .066, 2.28, .13, ink);
        p.box(at + side * .51, 1.57, .85, .045, 2.13, .045, amber);
        p.box(at + side * .3, 1.02, .64, .48, .45, .044, '#31679a');
      }
    }
    glazing(p, cursor, end);
    for (const wx of wheels) wheel(p, wx);
  }
  const rear = bus.sections[1];
  if (rear) {
    const start = bus.sections[0].end, gap = rear.start - start;
    p.box(start + gap / 2, 1.64, 0, gap, 2.66, 2.41, ink);
    for (let i = 0; i <= 12; i++) p.box(start + gap * i / 12, 1.64, 0, .048, 2.75, 2.53, '#697e95');
  }
  p.box(.025, 1.64, 0, .14, 2.62, 2.48, silver);
  p.box(-.06, 1.95, 0, .05, 1.93, 2.43, ink);
  p.box(-.095, 1.86, 0, .028, 1.51, 2.27, '#34556d');
  p.box(-.096, 2.79, 0, .03, .15, 1.35, '#ffbc39');
  p.box(-.04, .52, 0, .06, .29, 2.4, blue);
  p.box(-.082, .55, 0, .028, .15, .55, amber);
  for (const sign of [-1, 1]) {
    p.box(-.06, .83, sign * .95, .13, .16, .48, white);
    p.box(-.01, 2.59, sign * 1.38, .13, .074, .45, ink);
    p.box(-.13, 2.36, sign * 1.63, .22, .48, .21, ink);
    p.box(-.012, 2.36, sign * 1.63, .012, .4, .18, silver);
    p.box(bus.length, 1.55, sign * 1.14, .09, 2.41, .15, silver);
    p.box(bus.length + .054, .83, sign * 1.14, .05, .6, .127, '#e53830');
  }
  return p.group(material);
}

export function panel(width: number, material: MeshLambertMaterial) {
  const p = new Paint();
  p.box(0, 1.56, 0, width - .008, 2.15, .096, ink);
  p.box(0, 1.6, .053, width - .1, 1.87, .022, '#41627b');
  p.box(0, 1.56, .068, width - .064, .055, .012, ink);
  p.box(.14, 1.42, .072, .024, .3, .026, silver);
  return p.group(material);
}

// Cut the near wall and roof away for a direct view of the aisle, handrails
// and boarding zones. The moving panels remain in their exterior coordinates.
export function cabin(bus: VehicleShape, material: MeshLambertMaterial) {
  const p = new Paint();
  for (const s of bus.sections) {
    const span = s.end - s.start, center = s.start + span / 2;
    p.box(center, .36, 0, span, .23, 2.55, '#9eafba');
    p.box(center, .49, 0, span, .03, .76, '#607888');
    p.box(center, .93, -1.22, span, 1.12, .1, silver);
    p.box(center, 2.12, -1.22, span, 1.32, .1, ink);
    p.box(center, 2.8, -1.22, span, .12, .14, white);
    p.box(center, .31, 1.26, span, .22, .1, blue);
    for (let x = s.start + .68; x < s.end - .53; x += 1.32)
      p.box(x, 2.13, -1.15, 1.22, 1.18, .08, '#43647f');
    for (const side of [-1, 1]) {
      p.box(center, 2.52, side * .58, span - .44, .045, .045, amber);
      for (let x = s.start + .72; x < s.end - .35; x += .77) {
        if (side > 0 && s.doors.some(d => Math.abs(x - d.x) < 1.02)) continue;
        p.box(x, .65, side * .88, .14, .39, .32, trim);
        p.box(x, .91, side * .88, .5, .13, .56, '#3672ac');
        p.box(x + .23, 1.27, side * .88, .11, .76, .56, '#185888', -.09);
        p.box(x + .23, 1.65, side * .88, .12, .13, .54, '#61bae3');
        p.box(x + .24, 1.79, side * .88, .045, .05, .3, amber);
      }
    }
    for (const { x } of s.doors) {
      p.box(x, .49, 1.23, 1.26, .04, .22, amber);
      for (const side of [-1, 1]) {
        p.box(x + side * .7, 1.54, .65, .052, 2.19, .052, amber);
        p.box(x + side * .7, 1.31, .86, .05, .05, .5, amber);
        p.box(x + side * .65, 1.55, 1.25, .08, 2.33, .12, trim);
      }
    }
    for (const wx of s.wheels) wheel(p, wx);
  }
  if (bus.sections[1]) {
    const a = bus.sections[0].end, b = bus.sections[1].start;
    p.box((a + b) / 2, .37, 0, b - a, .23, 2.47, '#657482');
    for (let i = 0; i < 12; i++) p.box(a + (b - a) * i / 12, 1.53, -1.2, .05, 2.45, .15, '#97a5b2');
  }
  p.box(.09, 1.44, 0, .19, 2.12, 2.45, '#34556d');
  p.box(.39, 1.13, -.72, .53, .27, .81, ink);
  p.box(.5, 2.48, -.5, .2, .37, 1.13, trim);
  return p.group(material);
}

export function mountedButton(pole: boolean, material: MeshLambertMaterial) {
  const p = new Paint();
  if (pole) p.box(0, .23, -.07, .054, 2.08, .054, amber);
  p.disc(0, 0, 0, .111, .09, '#f8b61f');
  p.disc(0, 0, .062, .082, .05, '#c82133');
  return p.group(material);
}
