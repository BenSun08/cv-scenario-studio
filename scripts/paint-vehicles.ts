import { DirectionalLight, HemisphereLight, Mesh, MeshPhongMaterial, OrthographicCamera,
  Scene, WebGLRenderer } from 'three';
import { layouts, pixelsPerMetre } from '../src/assets/vehicle-layout';
import type { RasterSheet, VehicleLayout, View } from '../src/assets/vehicle-layout';
import { chassis, doorway } from '../src/visual/bus';

// Prove every changed pixel belongs to a registered aperture before writing the atlas.
function checkMasks(ctx: CanvasRenderingContext2D, sheet: RasterSheet) {
  const { width, cropHeight, doors } = sheet;
  const frames = ctx.getImageData(0, 0, width, cropHeight * 2).data;
  const pixels = new Uint32Array(frames.buffer);
  // A roofless body must not leave floating roof fittings over the far wall.
  if (sheet.file.endsWith('-top.png')) {
    for (let x = pixelsPerMetre; x < width - pixelsPerMetre; x++) {
      let painted = false;
      for (let y = 0; y < cropHeight / 4; y++) {
        const alpha = frames[(y * width + x) * 4 + 3]!;
        if (painted && !alpha) throw Error(`${sheet.file}: detached trim at ${x},${y}`);
        if (alpha === 255) painted = true;
      }
    }
  }
  const counts = doors.map(() => 0);
  const size = width * cropHeight;
  for (let i = 0; i < size; i++) {
    if (pixels[i] === pixels[i + size]) continue;
    const x = (i % width + .5) / width, y = (Math.floor(i / width) + .5) / cropHeight;
    const owner = doors.findIndex(({ mask: m }) => x > m.left && x < m.right && y > m.top && y < m.bottom);
    if (owner < 0) throw Error(`${sheet.file}: unregistered change at ${x},${y}`);
    counts[owner]!++;
  }
  if (counts.some(n => n < 500)) throw Error(`${sheet.file}: door leaves too small or missing`);
  return counts;
}

function paint(renderer: WebGLRenderer, layout: VehicleLayout, view: View) {
  const sheet = layout.views[view];
  const { width, height, cropHeight } = sheet;
  renderer.setSize(width, cropHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const top = view === 'top';
  const cx = layout.sections.at(-1)!.end / 2;
  const w = width / pixelsPerMetre / 2, h = cropHeight / pixelsPerMetre / 2;
  const camera = new OrthographicCamera(-w, w, h, -h, .1, 80);
  const cy = top ? 1.55 : 1.64;
  camera.position.set(cx, cy + (top ? 24 : 0), top ? 6.3 : 25);
  camera.lookAt(cx, cy, 0);
  const scene = new Scene();
  const key = new DirectionalLight(0xffffff, 2.05);
  key.position.set(-6, 10, 6);
  const fill = new DirectionalLight(0xc8eaff, 1.5);
  fill.position.set(5, 5, -6);
  scene.add(new HemisphereLight(0xe9f4ff, 0x8997af, 1.65), key, fill);
  const body = chassis(layout, top);
  const material = new MeshPhongMaterial({ vertexColors: true, shininess: 36, specular: '#323b46' });
  scene.add(new Mesh(body, material));
  for (const open of [false, true]) {
    const geometry = doorway(open, top);
    const leaves = layout.sections.flatMap(s => s.doors.map(({ x }) => {
      const leaf = new Mesh(geometry, material);
      leaf.position.x = x;
      return leaf;
    }));
    scene.add(...leaves);
    renderer.render(scene, camera);
    ctx.drawImage(renderer.domElement, 0, open ? cropHeight : 0);
    scene.remove(...leaves);
    geometry.dispose();
  }
  body.dispose();
  material.dispose();
  const changed = checkMasks(ctx, sheet);
  return { file: sheet.file, changed, png: canvas.toDataURL('image/png').split(',')[1] };
}

export function renderSheets() {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  try {
    return layouts.flatMap(layout => (['side', 'top'] as const).map(view => paint(renderer, layout, view)));
  } finally {
    renderer.dispose();
  }
}
