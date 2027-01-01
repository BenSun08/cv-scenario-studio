import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { byId, type Simulation } from '@cv/core';
import { buildBody, hardwarePoint, passengerView, type Perspective, type VehicleGeometry } from './body';
import type { Camera } from './camera';
import { DeviceFace } from './DeviceFace';
import type { Inspection } from './EditorPins';
import { Flat } from './Flat';
import { createRenderer } from './render';

type MeshFrame = { order: VehicleGeometry; camera: Camera; positions: number[]; cabin: boolean; fallback: () => void };
function Mesh({ order, camera, positions, cabin, fallback }: MeshFrame) {
  const node = useRef<HTMLCanvasElement>(null);
  const paint = useRef<(() => void) | null>(null);
  const frame = useRef({ camera, positions, cabin });
  useLayoutEffect(() => {
    const canvas = node.current!;
    let renderer: ReturnType<typeof createRenderer>;
    try { renderer = createRenderer(canvas, order); }
    catch { fallback(); return; }
    const draw = () => {
      const current = frame.current;
      try { renderer.draw(current.camera, current.positions, current.cabin); }
      catch { fallback(); }
    };
    const resize = new ResizeObserver(draw);
    resize.observe(canvas);
    paint.current = draw;
    canvas.addEventListener('webglcontextlost', fallback);
    return () => {
      resize.disconnect();
      canvas.removeEventListener('webglcontextlost', fallback);
      renderer.dispose();
      paint.current = null;
    };
  }, [order]);
  useLayoutEffect(() => {
    frame.current = { camera, positions, cabin };
    paint.current?.();
  }, [camera, cabin, positions.join(',')]);
  return <canvas aria-hidden="true" ref={node} />;
}

type Props = {
  language: 'en' | 'zh'; markers: string[]; selected: string | null;
  focus: string | null; highlight: string | null; locked: boolean; expand: ReactNode;
  onFocus: (id: string | null) => void; onLocate: (id: string) => void; onDoor: (id: string) => void;
} & ({ engine: Simulation; inspection?: never } | {
  engine?: never; inspection: Inspection;
});

const pct = (value: number, span: number) => 100 * value / span + '%';
const label = (n: number, en: boolean) => en ? 'Door ' + n : n + ' 号门';
const phases = {
  open: ['Open', '全开'], opening: ['Opening', '开启中'], closing: ['Closing', '关闭中'],
  closed: ['Closed', '关闭'], stopped: ['Stopped', '停位'],
};

export function PassengerVehicle({ engine, inspection, language, markers, selected, focus, highlight, locked, expand,
  onFocus, onLocate, onDoor }: Props) {
  const order: VehicleGeometry = engine ? engine.order : inspection.model;
  const bus = useMemo(() => buildBody(order), [order]);
  const [view, setView] = useState<Perspective>('3d');
  const [flatOnly, setFlatOnly] = useState(false);
  const [yaw, setYaw] = useState(.32);
  const [zoom, setZoom] = useState(1);
  const [ratio, setRatio] = useState(2.6);
  const scene = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; angle: number } | null>(null);
  const moved = useRef(false);
  const en = language === 'en';
  const t = (a: string, b: string) => en ? a : b;
  const flat = view === 'side' || view === 'top';
  const camera = useMemo(() => passengerView(view, bus, focus, yaw, zoom), [view, bus, focus, yaw, zoom]);
  const position = (id: string) => engine ? engine.position(id) : inspection.amount;
  const positions = order.doors.map(d => position(d.id));
  const left = (n: number) => pct(n, camera.width);
  const top = (n: number) => pct(n, camera.height);
  function fallback() { setFlatOnly(true); setView('side'); }
  function rotate(angle: number) { setYaw(Math.min(.92, Math.max(-.92, angle))); }
  function reset() { setZoom(1); setYaw(.32); onFocus(null); }
  useLayoutEffect(() => {
    const resize = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.height > 0) setRatio(entry.contentRect.width / entry.contentRect.height);
    });
    resize.observe(scene.current!);
    return () => resize.disconnect();
  }, []);
  const driver = engine?.order.channels.find(c => c.icon === 'driver');
  const lit = !!driver && engine?.channels.includes(driver.id);
  const driverPin = camera.project({ x: .52, y: 2.5, z: 1.25 });
  const mode = (v: Perspective, text: string) => <button type="button" aria-pressed={view === v}
    disabled={flatOnly && (v === '3d' || v === 'cabin')} onClick={() => setView(v)}>{text}</button>;
  return <section className="bus-stage" data-view={view} aria-label={t('Vehicle view', '车辆视图')}>
    <div className="view-tools">
      <div className="segments">{mode('3d', '3D')}{mode('side', t('Side', '侧视'))}{mode('top', t('Top', '俯视'))}</div>
      <div className="camera-tools">
        <select aria-label={t('Focus camera', '镜头定位')} value={focus ?? ''}
          onChange={e => { setZoom(1); onFocus(e.target.value || null); }}>
          <option value="">{t('Full bus', '整车')}</option>
          {order.doors.map((d, i) => <option key={d.id} value={d.id}>{label(i + 1, en)}</option>)}
        </select>
        {!flatOnly && <button type="button" aria-pressed={view === 'cabin'}
          onClick={() => setView(view === 'cabin' ? '3d' : 'cabin')}>
          {view === 'cabin' ? t('Exterior view', '车外视图') : t('Interior view', '车内视图')}</button>}
        <button type="button" aria-label={t('Zoom out', '缩小')} disabled={zoom <= .75}
          onClick={() => setZoom(Math.max(.75, zoom - .25))}>−</button>
        <button type="button" aria-label={t('Zoom in', '放大车辆')} disabled={zoom >= 2}
          onClick={() => setZoom(Math.min(2, zoom + .25))}>+</button>
        <button type="button" aria-label={t('Reset camera', '镜头复位')} onClick={reset}>↺</button>
        {expand}
      </div>
    </div>
    <div ref={scene} className="vehicle-area">
      <div className="fleet" tabIndex={flat ? -1 : 0} role="group"
        aria-label={flat ? t('Bus plan', '车辆平面图') : t('Use arrow keys to rotate', '用方向键旋转')}
        style={{ aspectRatio: camera.width / camera.height,
          ...(ratio > camera.width / camera.height ? { height: '100%' } : { width: '100%' }) }}
        onKeyDown={e => {
          if (!flat && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
            rotate(yaw + (e.key === 'ArrowLeft' ? -.1 : .1));
          }
        }}
        onPointerDownCapture={() => { moved.current = false; }}
        onPointerDown={e => {
          if (e.isPrimary && e.button === 0) drag.current = { x: e.clientX, y: e.clientY, angle: yaw };
        }}
        onPointerMove={e => {
          const start = drag.current;
          if (!start || !e.isPrimary) return;
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) {
            moved.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            if (!flat) rotate(start.angle + (e.clientX - start.x) / 230);
          }
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; moved.current = true; }}
        onLostPointerCapture={() => { drag.current = null; }}
        onClickCapture={e => { if (moved.current && e.detail > 0) { e.stopPropagation(); e.preventDefault(); } }}>
        {flat ? <Flat order={order} body={bus} box={camera} positions={positions} /> :
          <Mesh order={order} camera={camera} positions={positions} cabin={view === 'cabin'} fallback={fallback} />}
        {order.doors.map(({ id }, i) => {
          if (focus && focus !== id) return null;
          const p = camera.project({ x: bus.openings[i]!.x, y: 1.54, z: 1.27 });
          const state = engine?.door(id) ?? { sensor: false, phase: 'closed' as const, due: null };
          const stopping = engine?.holds(id) ?? [];
          const motion = ['opening', 'closing', 'stopped'].includes(state.phase);
          const name = label(i + 1, en);
          const info = (state.sensor ? t('Blocked', '防夹') : stopping.length && state.phase === 'open' ?
            t('Held', '保持') : motion ? phases[state.phase][en ? 0 : 1] + ' ' + Math.round(100 * positions[i]!) + '%' :
            state.due !== null ? ((state.due - (engine?.now ?? 0)) / 1000).toFixed(1) + ' s' : '');
          return <button key={id} type="button" className="gate-area" data-id={id} data-state={state.phase} data-position={positions[i]}
            data-hint={highlight === id} data-blocked={state.sensor} aria-disabled={locked}
            aria-label={(inspection ? '选择' : t('Operate ', '手动操作')) + name}
            style={{ left: left(p.x), top: top(p.y), width: left(1.22 * (flat ? 1 : Math.cos(yaw))),
              height: top(camera.top ? .8 : 2.18) }}
            onClick={() => { if (!locked) onDoor(id); }}>
            <span>{name}{info && <small>{info}</small>}</span>
          </button>;
        })}
        {inspection && order.doors.map(({ id }, i) => {
          if (focus && focus !== id) return null;
          const pin = camera.project({ x: bus.openings[i]!.x, y: .18, z: 1.27 });
          return <button key={'add-' + id} type="button" className="door-add"
            aria-label={label(i + 1, false) + '添加设备'} title="在此门区添加设备"
            style={{ left: left(pin.x), top: top(pin.y) }} onClick={() => inspection.add(id)}>＋</button>;
        })}
        {driver && !focus && <strong className="stop-board" data-lit={lit} aria-label={t('Onboard STOP', '车内 STOP')}
          style={{ left: left(driverPin.x), top: top(driverPin.y) }}>STOP</strong>}
        {inspection ? <inspection.Pins inspection={inspection} focus={focus} bus={bus} selected={selected}
          camera={camera} locate={onLocate} /> : markers.map(id => {
          const b = byId(engine.order.buttons, id);
          const point = hardwarePoint(bus, order, b, position(b.door));
          const p = camera.project(point);
          if (focus && b.door !== focus) return null;
          return <button key={id} type="button" className="device-pin" data-word={id+'#name'} data-id={id} data-door={b.door}
            data-light={engine?.backlight(id)} aria-pressed={selected === id}
            aria-label={t('Locate ', '定位') + b.name[language]} style={{ left: left(p.x), top: top(p.y) }}
            onClick={() => onLocate(id)}>
            {b.face ? <DeviceFace face={b.face} symbol={b.symbol} /> :
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13Z"/>
              <circle cx="12" cy="9" r="3" /></svg>}
          </button>;
        })}
      </div>
    </div>
    <div className="view-help">
      {flatOnly ? <span role="status">{t('3D unavailable · Flat views active', '3D 不可用 · 已启用平面图')}</span> :
        <span>{flat ? t('Front on the left', '左侧为车头') : t('Drag to rotate', '拖动旋转')}
          {' · '}{inspection ? '点门编辑' : locked ? t('Playback', '播放中') : t('Click a door for manual control', '点门手动控制')}</span>}
      {markers.length > 0 && <span>{inspection ? '拖动选中标记微调' : t('Pins only locate buttons', '标记仅定位按钮')}</span>}
    </div>
  </section>;
}
