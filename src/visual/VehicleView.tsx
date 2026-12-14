import { useLayoutEffect, useRef } from 'react';
import type { View } from '../assets/vehicle-layout';
import type { Vehicle } from '../presentation/project-runtime';

export type RasterImages = ReadonlyMap<string, HTMLImageElement>;

export function VehicleView({ vehicle, view, images }: { vehicle: Vehicle; view: View; images: RasterImages }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { layout, doors } = vehicle;
  const { file, width, cropHeight: height, doors: registration } = layout.views[view];
  const source = images.get(file)!;
  const label = layout.displayName + (view === 'side' ? ' · 侧视' : ' · 俯视');

  useLayoutEffect(() => {
    // Prefer software composition from the first frame. Switching GPU/CPU paths
    // on readback changes alpha rounding along the antialiased roof by one level.
    const ctx = canvas.current!.getContext('2d', { willReadFrequently: true })!;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(source, 0, 0, width, height, 0, 0, width, height);
    // Both frames use the same pixel grid. Replace the whole aperture,
    // including any transparent pixels, before scaling the finished image.
    for (const { id, mask } of registration) {
      if (!doors.find(d => d.id === id)!.open) continue;
      const x = Math.floor(mask.left * width), y = Math.floor(mask.top * height);
      const w = Math.ceil(mask.right * width) - x, h = Math.ceil(mask.bottom * height) - y;
      ctx.clearRect(x, y, w, h);
      ctx.drawImage(source, x, height + y, w, h, x, y, w, h);
    }
  }, [source, width, height, registration, doors]);

  return <div className="raster" data-view={view} style={{ aspectRatio: width / height }}>
    <canvas ref={canvas} role="img" aria-label={label} width={width} height={height}/>
    {registration.map(({ id, anchorX, anchorY }) => {
      const door = doors.find(d => d.id === id)!;
      return <span className="pin" key={id} data-open={door.open}
        style={{ left: anchorX * 100 + '%', top: anchorY * 100 + '%' }}>
        {door.number} 门{door.open && <span> · 开</span>}
      </span>;
    })}
  </div>;
}
