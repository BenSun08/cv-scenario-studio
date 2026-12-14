import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Bake painted primitives into a single vertex-coloured mesh per independently changing part.
export class Parts {
  private pieces: BufferGeometry[] = [];

  private paint(shape: BufferGeometry, bottom: string, top = bottom) {
    const piece = shape.index ? shape.toNonIndexed() : shape;
    const positions = piece.getAttribute('position');
    const rgb = new BufferAttribute(new Float32Array(positions.count * 3), 3);
    const a = new Color(bottom), b = new Color(top), tint = new Color();
    piece.computeBoundingBox();
    const { min, max } = piece.boundingBox!;
    for (let i = 0; i < positions.count; i++) {
      tint.lerpColors(a, b, (positions.getY(i) - min.y) / (max.y - min.y || 1));
      rgb.setXYZ(i, tint.r, tint.g, tint.b);
    }
    piece.deleteAttribute('uv');
    piece.setAttribute('color', rgb);
    this.pieces.push(piece);
  }

  box(x: number, y: number, z: number, w: number, h: number, d: number,
      color: string, radius = 0, top?: string, tilt = 0) {
    const g = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new BoxGeometry(w, h, d);
    this.paint(g.rotateZ(tilt).translate(x, y, z), color, top);
  }

  disc(x: number, y: number, z: number, radius: number, depth: number, color: string, arch = false) {
    const g = new CylinderGeometry(radius, radius, depth, radius > 0.2 ? 48 : 16,
      1, false, arch ? Math.PI * .5 : 0, arch ? Math.PI : 2 * Math.PI);
    this.paint(g.rotateX(Math.PI / 2).translate(x, y, z), color);
  }

  stripe(x: number, y: number, z: number, width: number, height: number, skew: number, color: string) {
    const g = new BoxGeometry(width, height, 0.008);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + skew * p.getY(i) / height);
    this.paint(g.translate(x, y, z), color);
  }

  build() {
    return mergeGeometries(this.pieces);
  }
}
