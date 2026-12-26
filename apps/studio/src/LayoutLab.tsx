import { useEffect, useMemo, useRef, useState } from 'react';
import { Vehicle } from '@cv/visuals';
import { byId, parseOrder, type Door, type Order } from '@cv/core';
import { Icon } from './Icons';

export const kindName = { 'swing-1': '单扇内摆', 'swing-2': '双扇内摆', 'slide-1': '单扇塞拉', 'slide-2': '双扇塞拉' };
const layouts = { 'solo-2': '单节两门', 'solo-3': '单节三门', 'artic-3': '铰接三门', 'artic-4': '铰接四门' };

function sample(source: Order, layout: Order['layout'], kind: Door['kind']) {
  const d2 = byId(source.doors, 'D2');
  const doors = Array.from({ length: Number(layout.at(-1)) }, (_, i) => ({
    ...(source.doors[i] ?? d2), kind, id: 'D' + (i + 1),
  }));
  return parseOrder({
    ...source, layout, doors, flows: [], requests: [],
    buttons: [
      { id: 'mounted', doorId: 'D2', mount: 'leaf', label: 'leaf-label' },
      { id: 'fixed', doorId: 'D2', mount: 'body', label: 'body-label' },
    ],
    texts: [{ id: 'leaf-label', zh: '门板按键', en: 'Door button' }, { id: 'body-label', zh: '车身按键', en: 'Fixed button' }],
    rules: [{ id: 'mobile-rule', buttonId: 'mounted', action: 'outside', targetId: 'D2' },
      { id: 'fixed-rule', buttonId: 'fixed', action: 'inside', targetId: 'D2' }],
  });
}

export function LayoutLab({ source, dismiss }: { source: Order; dismiss: () => void }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [layout, setLayout] = useState<Order['layout']>(source.layout);
  const [kind, setKind] = useState<Door['kind']>('slide-2');
  const [selected, setSelected] = useState('D2');
  const [marker, setMarker] = useState('mounted');
  const [located, setLocated] = useState('');
  const [amount, setAmount] = useState(0);
  const order = useMemo(() => sample(source, layout, kind), [source, layout, kind]);
  useEffect(() => { modal.current?.showModal(); }, []);
  function select(id: string) { setSelected(id); setLocated(''); }
  return <dialog ref={modal} onClose={dismiss} className="studio-lab" aria-label="布局试验">
    <div className="section-title">
      <h2><Icon name="grid" /> 布局试验</h2>
      <small>独立合成样例 · 不修改当前工程</small>
      <button aria-label="关闭布局试验" onClick={dismiss}><Icon name="close" /></button>
    </div>
    <div className="row lab-controls">
      <label>布局<select value={layout} onChange={e => { setLayout(e.target.value as Order['layout']); select('D2'); }}>
        {Object.entries(layouts).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <label>门型<select value={kind} onChange={e => setKind(e.target.value as Door['kind'])}>
        {Object.entries(kindName).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <label>2 号门挂点<select value={marker} onChange={e => { setMarker(e.target.value); select('D2'); }}>
        <option value="mounted">门板按键</option><option value="fixed">车身按键</option>
      </select></label>
    </div>
    <Vehicle order={order} selected={selected} onDoor={select} marker={marker} onMarker={setLocated}
      positions={order.doors.map(d => d.id === selected ? amount / 100 : 0)} />
    <div className="section-title">
      <strong>选中 {selected}{located && ' · ' + located}</strong>
      <label>开度 <input type="range" min="0" max="100" value={amount} onChange={e => setAmount(Number(e.target.value))} />
        {amount}%</label>
    </div>
  </dialog>;
}
