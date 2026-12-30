import { useMemo, useState } from 'react';
import {
  canEditButton, changeDoor, changeLayout, configureBody, doorPositions, impactOf, modelNames, moveMount, rebaseSaved, restorableScenes, restoreScene, publicFace,
  type Mount, type StudioProject, type VehicleBody,
} from '@cv/project';
import { EditorPins, PassengerVehicle } from '@cv/visuals';
import type { Edit } from './InitialPanel';
import { resources } from './storage';
import { areas, gate, geometryError, inspectGeometry, lengthM, mechanisms, section } from './geometry';
import { BodyFields, DoorFields, MountFields, type Mechanism } from './VehicleFields';
import { PolicySummary } from './DelayPanel';
import { LayoutSheet } from './LayoutSheet';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import './vehicle.css';

export type VehicleProps = {
  p: StudioProject; apply: Edit; selected: string; select: (id: string) => void;
  quick: () => void; add: (door: string) => void; pending: (dirty: boolean) => void; sources: () => void;
};

export function VehiclePanel({ p, apply, selected, select, pending, sources, add, quick }: VehicleProps) {
  const { vehicle: { doors, layout, body, mounts }, devices: { buttons } } = p;
  const model = useMemo(() => inspectGeometry(p), [p]);
  const faces = useMemo(() => {
    const profiles = new Map(p.studio.profiles?.map(r => [r.owner,r.face]));
    return new Map(buttons.map(b => [b.id, { symbol: b.symbol, face: publicFace(profiles.get(b.id) ?? null,p.assets.icons) }]));
  },[p,buttons]);
  const [closeUp, setCloseUp] = useState(false);
  const [amount, setAmount] = useState(0);
  const [error, setError] = useState('');
  const [replace, showLayout] = useState(false);
  const [proposal, offer] = useState<Proposal>();
  const [inputs, setInputs] = useState(new Map<string, VehicleBody | Mechanism | Mount>());
  const positions = doorPositions(p.vehicle);
  const current = doors.findIndex(d => d.id === selected || d.leaves.some(l => l.id === selected));
  const door = doors[current];
  const button = buttons.find(b => b.id === selected || b.mountId === selected);
  const mount = mounts.find(m => m.id === button?.mountId || m.id === selected);
  const editPoint = mount && inputs.get(mount.id) as Mount | undefined;
  const staged = editPoint && mount && mount.door === editPoint.door && mount.mount === editPoint.mount &&
    mount.leaf === editPoint.leaf && editPoint.u >= 0 && editPoint.u <= 1 && editPoint.height >= 600 && editPoint.height <= 2000
    ? { u: editPoint.u, height: editPoint.height } : null;
  const active = door?.id ?? mount?.door;
  // The same device may move or be selected in another view. Derive its
  // current door from the draft rather than remembering the previous door.
  const validFocus = closeUp && active && doors.some(d => d.id === active) ? active : null;
  const gaps = new Set(p.sources.pending.map(g => g.owner));

  function locate(id: string) {
    select(id);
    setError('');
    if (id === 'vehicle') setCloseUp(false);
  }
  function stage(id: string, value: VehicleBody | Mechanism | Mount | undefined) {
    const next = new Map(inputs);
    if (value) next.set(id, value);
    else next.delete(id);
    setInputs(next);
    pending(next.size > 0);
    setError('');
  }
  function propose(title: string, roots: string[], action: () => StudioProject, finish: () => void) {
    try {
      const next = action();
      offer({ title, next, rows: impactOf(p, roots), finish });
      showLayout(false); setError('');
    } catch (e) { showLayout(false); setError(geometryError(e)); }
  }
  function accept() {
    if (!proposal) return;
    // A background recovery never changes the draft. A manual save can
    // complete while this dialog is open and advances the persisted identity.
    apply(() => proposal.next.manifest.snapshot === p.manifest.snapshot ? proposal.next : rebaseSaved(proposal.next, p));
    proposal.finish?.();
    offer(undefined);
  }
  const editBody = (v: VehicleBody) => propose('调整车身尺寸与门位', ['vehicle', ...body.sections.map(s => s.id)],
    () => configureBody(p, v), () => stage('vehicle', undefined));
  const nodes = new Map(mounts.map(m => [m.id, m]));
  const flags = (id: string) => inputs.has(id) ? ' · 未应用' : gaps.has(id) ? ' · 失效' : '';
  const placed = buttons.filter(b => nodes.has(b.mountId));
  return <div className="vehicle-workspace">
    <section className="panel vehicle-finder">
      <div className="section-title"><h2>车身结构</h2><small>{doors.length} 门</small></div>
      <div className="structure">
        <button aria-pressed={selected === 'vehicle' || selected === p.order.id} onClick={() => locate('vehicle')}>
          {modelNames[layout]}{flags('vehicle')}<small>尺寸与安装区</small></button>
        {positions.map(d => <button key={d.id} aria-pressed={active === d.id} onClick={() => locate(d.id)}>
          {gate(d.index)} · {section(d.section)}{flags(d.id)}
          <small>{mechanisms[doors[d.index]!.kind]} · {d.positionMm} mm</small>
        </button>)}
      </div>
      <div className="section-title"><h2>安装点</h2><small>{placed.length}</small></div>
      <div className="structure mount-list">{placed.map(b => {
        const m = nodes.get(b.mountId)!;
        const invalid = gaps.has(m.id);
        return <button key={b.id} aria-pressed={selected === b.id || selected === m.id} data-invalid={invalid}
          data-mount-id={m.id} aria-label={(invalid ? '定位失效安装点 ' : '安装点 ') + b.name.zh} onClick={() => locate(b.id)}>
          {b.name.zh}{flags(m.id)}<small>{areas[m.mount]} · {invalid ? '请重新定位' : gate(doors.findIndex(d => d.id === m.door))}</small>
        </button>;
      })}</div>
    </section>
    <div className="column vehicle-column">
      <section className="panel geometry-card">
        <div className="section-title">
          <h2>{modelNames[layout]}　<span>{lengthM(p)} m</span></h2>
          <button onClick={() => showLayout(true)} disabled={inputs.size > 0}>更换车型</button>
        </div>
        <PassengerVehicle inspection={{ model, amount, add, staged, faces, Pins: EditorPins,
          move: pos => { if (mount && (!editPoint || staged)) stage(mount.id, { ...mount, ...pos }); } }} language="zh" markers={model.buttons.map(b => b.id)}
          focus={validFocus} locked={false} expand={null} selected={button?.id ?? null} highlight={active ?? null}
          onLocate={locate} onDoor={locate} onFocus={id => { if (id) locate(id); setCloseUp(!!id); }} />
        <div className="motion-track">
          <label>门扇行程<input type="range" min={0} max={100} value={amount * 100}
            onChange={e => setAmount(e.target.valueAsNumber / 100)} /></label><strong>{Math.round(amount * 100)}%</strong>
        </div>
      </section>
      <div className="row view-foot">
        <span>仅检查几何 · 门扇行程不改变订单初态</span>
        {active && doors.some(d => d.id === active) && <button onClick={() => setCloseUp(!closeUp)}>
          {validFocus ? '返回整车' : '门区特写'}</button>}
      </div>
      {inputs.size > 0 && <div className="row input-notice">
        <span>尚有 {inputs.size} 处未应用</span>
        {[...inputs.keys()].map(id => <button key={id} onClick={() => locate(id)}>
          {id === 'vehicle' ? '车身尺寸' : buttons.find(b => b.mountId === id)?.name.zh ?? gate(doors.findIndex(d => d.id === id))}
        </button>)}
      </div>}
    </div>
    <aside className="panel geometry-form">
      <div className="section-title">
        <h2>{door ? gate(current) + ' · ' + section(door.section) : button ? button.name.zh : '车身与门位'}</h2>
        <button onClick={() => { select(door?.id ?? button?.id ?? 'vehicle'); sources(); }}>查看来源</button>
      </div>
      <div className="pane-body">
        {error && <p role="alert" className="order-issue">{error}</p>}
        {active && <PolicySummary p={p} door={active} />}
        {door ? <>
          <DoorFields value={inputs.get(door.id) as Mechanism | undefined ?? { kind: door.kind, direction: door.direction ?? 'auto' }}
            door={door} stage={v => stage(door.id, v)} changed={inputs.has(door.id)}
            apply={v => propose(gate(current) + ' · ' + mechanisms[v.kind], [door.id, ...door.leaves.map(l => l.id)],
              () => changeDoor(p, door.id, v.kind, v.direction, resources), () => stage(door.id, undefined))} />
          <div className="object-keys"><h3>本门设备</h3>
            <button onClick={() => add(door.id)}>＋ 在此门区添加</button>
            {buttons.filter(b => nodes.get(b.mountId)?.door === door.id).map(b => <button key={b.id}
              onClick={() => locate(b.id)}>{b.name.zh}{flags(b.mountId)}</button>)}
          </div>
        </> : mount ? <>
          {gaps.has(mount.id) && <p className="order-issue">原门区或门扇已失效。请选择有效的门区与安装点。</p>}
          {button && !gaps.has(mount.id) && canEditButton(p,button.id) &&
            <button className="primary" onClick={()=>{ select(button.id); quick(); }}>快速修改</button>}
          <MountFields p={p} value={inputs.get(mount.id) as Mount | undefined ?? mount}
            stage={v => stage(mount.id, v)} changed={inputs.has(mount.id)}
            apply={v => propose('重新定位 · ' + (button?.name.zh ?? '安装点'), [mount.id],
              () => moveMount(p, mount.id, v), () => stage(mount.id, undefined))} />
          {button && restorableScenes(p).filter(s => s.buttons.includes(button.id)).map(s =>
            <button key={s.id} disabled={inputs.size > 0} onClick={() =>
              propose('恢复场景 ' + s.id + ' · ' + s.name.zh, [s.id], () => restoreScene(p, s.id), () => locate(button.id))}>
              恢复场景 {s.id}</button>)}
        </> : <BodyFields layout={layout} changed={inputs.has('vehicle')} stage={v => stage('vehicle', v)}
          value={inputs.get('vehicle') as VehicleBody | undefined ?? body} apply={editBody} />}
      </div>
    </aside>
    {replace && <LayoutSheet p={p} close={() => showLayout(false)} stage={(target, mapping) =>
      propose(modelNames[layout] + ' → ' + modelNames[target], ['vehicle', ...doors.flatMap(d => [d.id, ...d.leaves.map(l => l.id)])],
        () => changeLayout(p, target, mapping), () => locate('vehicle'))} />}
    {proposal && <ImpactSheet p={p} proposal={proposal} accept={accept} close={() => offer(undefined)} />}
  </div>;
}
