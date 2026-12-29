import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import type { CustomerButton, CustomerFace } from '@cv/core';
import { DeviceFace } from './DeviceFace';
import { hardwarePoint, type Bus, type VehicleGeometry } from './body';
import type { Camera } from './camera';

type Pin = VehicleGeometry['buttons'][number];
type Pixel = { x: number; y: number };
type Position = Pick<Pin,'u' | 'height'>;
type Drag = { id: string; start: Pixel; initial: Position; du: Pixel; dh: Pixel };
export type Inspection = {
  Pins: typeof EditorPins; faces: Map<string, { symbol: CustomerButton['symbol']; face: CustomerFace | undefined }>;
  model: VehicleGeometry; amount: number; add: (id: string) => void;
  move: (point: Position) => void; staged: Position | null;
};
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max,v));

// Invert the actual projected mount axes. Top view has no height axis.
// With a leaf viewed edge on, keep its invisible coordinate unchanged.
function movement(drag: Drag, e: PointerEvent): Position {
  const { du, dh, initial, start } = drag;
  const dx = e.clientX - start.x, dy = e.clientY - start.y;
  const u = Math.abs(du.x) < 2 ? 0 : dx / du.x;
  const h = Math.abs(dh.y) < 2 ? 0 : (dy - du.y * u) / dh.y;
  return { u: Math.round(clamp(initial.u + u, 0, 1) * 1000) / 1000,
    height: Math.round(clamp(initial.height + 1000 * h, 600, 2000)) };
}

// Read the actual label and button bounds. They depend on the camera,
// locale and viewport. The physical mount stays at its projected point.
function measure(layer: HTMLDivElement) {
  const origin = layer.getBoundingClientRect();
  const fleet = layer.parentElement!;
  const viewport = fleet.parentElement!.getBoundingClientRect();
  const local = (box: DOMRect) => ({
    left: box.left - origin.left, right: box.right - origin.left,
    top: box.top - origin.top, bottom: box.bottom - origin.top,
  });
  const controls = [...fleet.querySelectorAll('.gate-area span, .door-add')].map(el => local(el.getBoundingClientRect()));
  return { width: origin.width, bounds: local(viewport), controls };
}

const offsets = [0, -26, 26, -52, 52].flatMap(x =>
  Array.from({ length: 13 }, (_, n) => ({ x, y: (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 25 })))
  .sort((a,b) => Math.hypot(a.x,a.y) - Math.hypot(b.x,b.y));

function offset(used: Pixel[], center: Pixel, layout: ReturnType<typeof measure>) {
  const { bounds, controls } = layout;
  const margin = 14;
  for (const delta of offsets) {
    const x = center.x + delta.x, y = center.y + delta.y;
    if (x < bounds.left + margin || x > bounds.right - margin ||
        y < bounds.top + margin || y > bounds.bottom - margin) continue;
    if (controls.some(r => x > r.left-margin && x < r.right+margin &&
        y > r.top-margin && y < r.bottom+margin)) continue;
    if (used.every(p => Math.hypot(p.x - x, p.y - y) >= 24)) return { x, y };
  }
  return center;
}

export function EditorPins({ inspection, bus, selected, camera, focus, locate }: {
  inspection: Inspection; bus: Bus; selected: string | null; camera: Camera;
  focus: string | null; locate: (id: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [layout, setLayout] = useState<ReturnType<typeof measure>>();
  useLayoutEffect(() => {
    const el = ref.current!;
    const update = () => setLayout(measure(el));
    const resize = new ResizeObserver(update);
    resize.observe(el);
    resize.observe(el.parentElement!.parentElement!);
    update();
    return () => resize.disconnect();
  }, [camera, focus]);
  const scale = (layout?.width ?? 0) / camera.width;
  const { model, amount } = inspection;
  const project = (b: Pin) => {
    const point = camera.project(hardwarePoint(bus, model, b, amount));
    return { x: point.x * scale, y: point.y * scale };
  };
  const visible = model.buttons.filter(b => !focus || b.door === focus);
  const used: Pixel[] = [];
  const markers = visible.sort((a,b) => Number(b.id === selected) - Number(a.id === selected)).slice(0,40);
  return <div ref={ref} className="editor-pins">
    {layout && layout.width > 0 && markers.map(button => {
      const appearance = inspection.faces.get(button.id);
      const active = selected === button.id;
      const b = active && inspection.staged ? { ...button, u: inspection.staged.u, height: inspection.staged.height } : button;
      const center = project(b);
      const label = offset(used, center, layout);
      const dx = label.x - center.x, dy = label.y - center.y;
      used.push(label);
      const pin = hardwarePoint(bus, model, b, amount);
      const begin = (e: PointerEvent<HTMLButtonElement>) => {
        if (!active || !e.isPrimary || e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const diff = (a: Pixel, b: Pixel) => ({ x: a.x - b.x, y: a.y - b.y });
        drag.current = { id: b.id, start: { x: e.clientX, y: e.clientY }, initial: b,
          du: diff(project({ ...b, u: 1 }), project({ ...b, u: 0 })),
          dh: diff(project({ ...b, height: 1600 }), project({ ...b, height: 600 })) };
      };
      return <span key={b.id}>
        {(dx !== 0 || dy !== 0) && <i style={{ left: center.x, top: center.y, height: Math.hypot(dx, dy),
          transformOrigin: 'top left', transform: 'rotate(' + Math.atan2(-dx, dy) + 'rad)' }} />}
        <button type="button" className="device-pin" data-id={b.id} data-door={b.door}
          data-anchor-x={pin.x} data-anchor-y={pin.y} data-anchor-z={pin.z}
          aria-label={'定位' + b.name.zh} aria-pressed={active} title={b.name.zh + (active ? ' · 拖动微调' : '')}
          style={{ left: label.x, top: label.y }} onPointerDown={begin}
          onPointerMove={e => {
            const d = drag.current;
            if (d?.id === b.id && e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId) &&
              Math.hypot(e.clientX - d.start.x, e.clientY - d.start.y) >= 3) inspection.move(movement(d, e));
          }}
          onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
          onClick={() => locate(b.id)}>
          {appearance?.face ? <DeviceFace face={appearance.face} symbol={appearance.symbol} /> :
          <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="1"/></svg>}
        </button>
      </span>;
    })}
    {visible.length > markers.length && <small>已显示 {markers.length} 个标记，在清单中选择其余设备可定位</small>}
  </div>;
}
