import { availablePoint, bodyPreset, type DoorDirection, type Mount, type StudioProject, type VehicleBody } from '@cv/project';
import { areas, gate, mechanisms, section } from './geometry';

type Door = StudioProject['vehicle']['doors'][number];
export type Mechanism = { kind: Door['kind']; direction: DoorDirection };
type Fields<T> = { value: T; changed: boolean; stage: (v: T | undefined) => void; apply: (v: T) => void };

function Dimensions({ name, value, set, min, max }: {
  name: string; value: number; set: (value: number) => void; min: number; max: number;
}) {
  return <label>{name}<input type="number" min={min} max={max} aria-label={name}
    value={Number.isFinite(value) ? value : ''} onChange={e => set(e.target.valueAsNumber)} /></label>;
}

export function BodyFields({ layout, value, stage, apply, changed }: Fields<VehicleBody> & { layout: StudioProject['vehicle']['layout'] }) {
  let seq = 0;
  const update = (index: number, field: 'stationsMm' | 'axlesMm' | 'lengthMm', pos: number, n: number) => {
    const next = structuredClone(value);
    const part = next.sections[index]!;
    if (field === 'lengthMm') part.lengthMm = n;
    else part[field][pos] = n;
    stage(next);
  };
  return <>
    {value.sections.map((s, n) => <div key={s.id} className="dimensions">
      <h3>{section(s.id)} · 自本段最前端量取</h3>
      <Dimensions name={section(s.id) + '长度 mm'} value={s.lengthMm} min={5000} max={16000} set={v => update(n, 'lengthMm', 0, v)} />
      {n === 0 && value.sections.length === 2 &&
        <Dimensions name="连接段 mm" value={value.jointMm} min={400} max={2200} set={jointMm => stage({ ...value, jointMm })} />}
      {s.stationsMm.map((v, i) => <Dimensions key={i} name={gate(seq++) + '中心 mm'} value={v} min={720} max={s.lengthMm - 720}
        set={val => update(n, 'stationsMm', i, val)} />)}
      {s.axlesMm.map((v, i) => <Dimensions key={i + 'axle'} name={section(s.id) + '车轴 ' + (i + 1) + ' mm'} value={v}
        min={560} max={s.lengthMm - 560} set={val => update(n, 'axlesMm', i, val)} />)}
    </div>)}
    <div className="row">
      <button className="primary" disabled={!changed} onClick={() => apply(value)}>应用尺寸</button>
      {changed && <button onClick={() => stage(undefined)}>还原输入</button>}
      <button onClick={() => apply(bodyPreset(layout))}>恢复车型预设</button>
    </div>
    <p className="muted">门距至少 1500 mm，与车轴相距至少 1240 mm。请给塞拉门预留滑动空间。</p>
  </>;
}

export function DoorFields({ value, stage, apply, changed, door }: Fields<Mechanism> & { door: Door }) {
  return <>
    <label>门型<select aria-label="门型" value={value.kind}
      onChange={e => stage({ kind: e.target.value as Mechanism['kind'], direction: 'auto' })}>
      {Object.entries(mechanisms).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
    </select></label>
    {value.kind.endsWith('1') ? <label>单扇方向<select aria-label="单扇方向" value={value.direction}
      onChange={e => stage({ ...value, direction: e.target.value as DoorDirection })}>
      <option value="auto">随预设</option><option value="front">朝车头</option><option value="rear">朝车尾</option>
    </select></label> : <p className="muted">双扇沿前后两侧对开</p>}
    <div className="row">
      <button className="primary" disabled={!changed} onClick={() => apply(value)}>应用门型</button>
      {changed && <button onClick={() => stage(undefined)}>还原输入</button>}
    </div>
    <div className="object-keys"><h3>当前门扇</h3>
      {door.leaves.map((leaf, i) => <p key={leaf.id}>{i + 1} · <code>{leaf.id}</code></p>)}</div>
  </>;
}

export function MountFields({ p, value, stage, apply, changed }: Fields<Mount> & { p: StudioProject }) {
  const door = p.vehicle.doors.find(d => d.id === value.door);
  const valid = !value.leaf || door?.leaves.some(l => l.id === value.leaf);
  const preset = door && availablePoint(p, value.door, value.mount, value);
  return <>
    <label>所属门区<select aria-label="所属门区" value={value.door} onChange={e => stage({ ...value, door: e.target.value, leaf: null })}>
      {!door && <option value={value.door}>失效 · {value.door}</option>}
      {p.vehicle.doors.map((d, i) => <option key={d.id} value={d.id}>{gate(i)} · {section(d.section)}</option>)}
    </select></label>
    <label>安装区<select aria-label="安装区" value={value.mount} onChange={e =>
      stage({ ...value, mount: e.target.value as Mount['mount'], leaf: null })}>
      {Object.entries(areas).map(([id,name]) => <option key={id} value={id}>{name}</option>)}
    </select></label>
    {value.mount === 'leaf' && <label>依附门扇<select aria-label="依附门扇" value={value.leaf ?? ''} onChange={e =>
      stage({ ...value, leaf: e.target.value || null })}>
      <option value="">请选择对应门扇</option>
      {!valid && <option value={value.leaf!}>失效 · {value.leaf}</option>}
      {door?.leaves.map((l, i) => <option key={l.id} value={l.id}>{i + 1} 号门扇 · {l.id}</option>)}
    </select></label>}
    <div className="dimensions">
      <Dimensions name="横向位置 %" value={Number((value.u * 100).toFixed(3))} min={0} max={100} set={n => stage({ ...value, u: n / 100 })} />
      <Dimensions name="离地高度 mm" value={value.height} min={600} max={2000} set={height => stage({ ...value, height })} />
    </div>
    <div className="row">
      <button className="primary" disabled={!changed || !door || !valid || value.mount === 'leaf' && !value.leaf}
        onClick={() => apply(value)}>应用位置</button>
      <button disabled={!preset} onClick={() => preset && stage({ ...value, ...preset })}>恢复挂点预设</button>
      {door && !preset && <small>此安装区没有空闲预设位置。可手动微调或改选安装区。</small>}
      {changed && <button onClick={() => stage(undefined)}>还原输入</button>}
    </div>
    <p className="muted">沿选中标记拖动。俯视仅调横向位置。更换安装区时先应用位置。</p>
  </>;
}
