import { useMemo, useState } from 'react';
import { bodyPreset, mapDoors, modelNames, type DoorMap, type StudioProject } from '@cv/project';
import { BusProfile, Sheet } from './OrderControls';
import { gate, section } from './geometry';

type Layout = StudioProject['vehicle']['layout'];
const roles = { entry: '前门', middle: '中门', rear: '后门' };
const options = Object.keys(modelNames) as Layout[];

export function LayoutSheet({ p, close, stage }: {
  p: StudioProject; close: () => void; stage: (layout: Layout, mapping: DoorMap[]) => void;
}) {
  const [target, set] = useState(options.find(key => key !== p.vehicle.layout)!);
  const [mapping, assign] = useState<DoorMap[]>([]);
  const rows = useMemo(() => mapDoors(p, target), [p, target]);
  const body = bodyPreset(target);
  const slots = body.sections.flatMap(s => s.stationsMm.map(mm => section(s.id) + ' · ' + mm + ' mm'));
  const collision = new Set(mapping.map(m => m.to)).size !== mapping.length;
  return <Sheet title="更换车型" onClose={close}>
    <div className="model-options">
      <div>当前 · {modelNames[p.vehicle.layout]}<BusProfile body={p.vehicle.body} /></div>
      <label>目标车型<select aria-label="目标车型" value={target} onChange={e => {
        set(e.target.value as Layout); assign([]);
      }}>{options.filter(id => id !== p.vehicle.layout).map(id =>
        <option value={id} key={id}>{modelNames[id]}</option>)}</select><BusProfile body={body} /></label>
    </div>
    <div className="row">
      <p className="grow">保留原门身份与绑定。未关联的门保留失效位置，新门使用独立初值。</p>
      <button onClick={() => assign(rows.flatMap(r => r.suggested === null ? [] : [{ from: r.from, to: r.suggested }]))}>采用建议</button>
    </div>
    {rows.map(r => <div key={r.from} className="map-row">
      <span><strong>原 {gate(r.index)} · {section(r.section)} · {roles[r.role]}</strong>
        <small>{r.positionMm} mm · {r.reason}{r.suggested === null ? '' : ' → ' + gate(r.suggested)}</small></span>
      <select aria-label={'原 ' + gate(r.index) + '对应'} value={mapping.find(m => m.from === r.from)?.to ?? ''}
        onChange={e => {
          const to = e.target.value;
          assign([...mapping.filter(m => m.from !== r.from), ...to ? [{ from: r.from, to: Number(to) }] : []]);
        }}>
        <option value="">暂不关联</option>
        {slots.map((slot, i) => <option value={i} key={i}>{gate(i)} · {slot}</option>)}
      </select>
    </div>)}
    {collision && <p role="alert" className="order-issue">目标门重复，请逐项调整。</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={collision} onClick={() => stage(target, mapping)}>核对换型影响</button></div>
  </Sheet>;
}
