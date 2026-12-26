import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Order } from '@cv/core';
import { anchor, shape, type View } from './vehicle';
import { viewBox, type Camera } from './camera';
import { createRenderer } from './render';
import { Flat } from './Flat';
import './vehicle.css';

type Props = {
  order: Order;
  positions: number[];
  selected: string;
  marker?: string | undefined;
  onDoor: (id: string) => void;
  onMarker: (id: string) => void;
  english?: boolean;
  manual?: boolean;
};

function Model({ order, box, positions, unavailable }: Pick<Props, 'order' | 'positions'> & {
  box: Camera; unavailable: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReturnType<typeof createRenderer> | null>(null);
  const latest = useRef({ box, positions });
  useLayoutEffect(() => {
    const canvas = ref.current!;
    try {
      const layer = createRenderer(canvas, order);
      renderer.current = layer;
      const resize = new ResizeObserver(() => layer.draw(latest.current.box, latest.current.positions));
      resize.observe(canvas);
      canvas.addEventListener('webglcontextlost', unavailable);
      return () => {
        canvas.removeEventListener('webglcontextlost', unavailable);
        resize.disconnect();
        layer.dispose();
        renderer.current = null;
      };
    } catch {
      unavailable();
    }
  }, [order]);
  useLayoutEffect(() => {
    latest.current = { box, positions };
    try { renderer.current?.draw(box, positions); } catch { unavailable(); }
  });
  return <canvas aria-hidden="true" ref={ref} className="cv-plane" />;
}

const names = { '3d': ['3D', '3D'], side: ['侧视', 'Side'], top: ['俯视', 'Top'], detail: ['特写', 'Detail'] } as const;
export function Vehicle({ order, positions, selected, marker, onDoor, onMarker, english = false, manual }: Props) {
  const [view, setView] = useState<View>('3d');
  const [unavailable, setUnavailable] = useState(false);
  const [yaw, setYaw] = useState(.365);
  const drag = useRef<{ start: number; yaw: number } | null>(null);
  const lang = english ? 1 : 0;
  const bus = shape(order.layout);
  const index = Math.max(0, order.doors.findIndex(d => d.id === selected));
  const focus = bus.openings[index]!.x;
  const box = viewBox(view, bus.length, focus, yaw);
  const button = order.buttons.find(b => b.id === marker && b.doorId === selected);
  const site = button && anchor(order.doors[index]!, button, positions[index]!);
  const point = site && box.project({ ...site, x: site.x + focus });
  const name = button && order.texts.find(t => t.id === button.label);
  const label = name && (english ? name.en : name.zh);
  const fallback = () => { setUnavailable(true); setView('side'); };
  useEffect(() => { if (unavailable && view === '3d') setView('side'); }, [unavailable, view]);
  const pct = (v: number, span: number) => 100 * v / span + '%';

  return <div className="cv-vehicle" data-view={view}>
    <div className="cv-viewbar">
      <div role="group" aria-label={english ? 'Vehicle view' : '车辆视图'} className="cv-options">
        {(Object.keys(names) as View[]).map(v => <button type="button" key={v}
          disabled={v === '3d' && unavailable} aria-pressed={v === view}
          onClick={() => setView(v)}>{names[v][lang]}</button>)}
      </div>
      {unavailable && <span role="status">{english ? '3D unavailable' : '3D 不可用 · 平面模式'}</span>}
      {view === '3d' && <button type="button" className="cv-reset" onClick={() => setYaw(.365)}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M3 11a9 9 0 1 1 2 7M3 4v7h7" />
        </svg>{english ? 'Reset view' : '复位'}</button>}
    </div>
    <div className="cv-body-frame">
      <div className="cv-board" style={{ aspectRatio: box.width / box.height }}
        onPointerDown={e => {
          if (view !== '3d' || (e.target as Element).closest('button')) return;
          drag.current = { start: e.clientX, yaw };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e => {
          if (drag.current) setYaw(Math.max(-.76, Math.min(.76, drag.current.yaw + (e.clientX - drag.current.start) / 240)));
        }}
        onLostPointerCapture={() => { drag.current = null; }}>
        {view === '3d'
          ? <Model order={order} box={box} positions={positions} unavailable={fallback} />
          : <Flat order={order} box={box} positions={positions} />}
        {order.doors.map((door, i) => {
          if (view === 'detail' && door.id !== selected) return null;
          const pos = box.project({ x: bus.openings[i]!.x, y: 1.58, z: 1.29 });
          const text = english ? 'Door ' + (i + 1) : (i + 1) + ' 号门';
          return <button type="button" key={door.id} data-door={door.id} className="cv-door"
            aria-label={(manual ? (english ? 'Operate ' : '手动操作') : (english ? 'Select ' : '选择')) + text}
            aria-pressed={selected === door.id} onClick={() => onDoor(door.id)}
            style={{ left: pct(pos.x, box.width), top: pct(pos.y, box.height), width: pct(1.35, box.width),
              height: pct(box.top ? .72 : 2.45, box.height) }}>
            <span>{text}</span>
          </button>;
        })}
        {button && point && <button type="button" className="cv-pin" data-device={button.id}
          aria-label={(english ? 'Locate ' : '定位') + label} onClick={() => onMarker(button.id)}
          style={{ left: pct(point.x, box.width), top: pct(point.y, box.height) }} />}
      </div>
    </div>
    <div className="cv-caption">
      <span>← {english ? 'Front' : '车头'}</span>
      <span>{manual
        ? (english ? 'Doors operate manually · Marker locates only' : '点门手动操作 · 标记只定位')
        : manual === false
          ? (english ? 'Playback · Select to locate' : '演示模式 · 点门定位')
          : (english ? 'Select a door to inspect' : '点选车门查看配置')}
        {view === '3d' && (english ? ' · Drag to rotate' : ' · 拖动旋转')}</span>
    </div>
  </div>;
}
