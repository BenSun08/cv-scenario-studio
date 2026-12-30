import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Customer } from '@cv/core';
import {
  bodyPreset, createOrder, modelName, modelNames, referenceOrder, type Difference, type StudioProject,
} from '@cv/project';
import { Icon } from '../Icons';
import { OrderDraft } from './draft';
import { resources } from './storage';

export const SheetGuard = createContext<(open: boolean) => void>(() => {});

export function DetailSwitch({ checked, change }: { checked:boolean; change:(show:boolean) => void }) {
  return <label className="check-line">
    <input type="checkbox" checked={checked} onChange={e => change(e.target.checked)} />显示工程标识与路径
  </label>;
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const guard = useContext(SheetGuard);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    guard(true);
    return () => { el.close(); guard(false); };
  }, []);
  return <dialog className="panel order-sheet" ref={ref} aria-label={title} onCancel={onClose}>
    <div className="section-title">
      <h2>{title}</h2>
      <button aria-label={'关闭' + title} onClick={onClose}><Icon name="close" /></button>
    </div>
    <div className="sheet-body">{children}</div>
  </dialog>;
}

type Body = NonNullable<Customer['body']>;
export function BusProfile({ body }: { body: Body }) {
  const length = body.jointMm + body.sections.reduce((n, s) => n + s.lengthMm, 0);
  const scale = 274 / Math.max(length, 17400);
  const x = (300 - length * scale) / 2;
  const first = body.sections[0]!.lengthMm;
  return <svg className="order-profile" viewBox="0 0 300 72" aria-hidden="true">
    <ellipse cx="150" cy="60" rx={length * scale / 2 + 4} ry="3" fill="#ccdae4" />
    {body.jointMm > 0 && <g>
      <rect x={x + first * scale - 4} y="16" width={body.jointMm * scale + 8} height="37" fill="#70879b" />
      {Array.from({ length: 7 }, (_, i) => <path key={i} d={'M' + (x + (first + i * body.jointMm / 7) * scale) + ' 16v37'}
        stroke="#475e74" strokeWidth="1.4" />)}
    </g>}
    {body.sections.map(s => {
      const w = s.lengthMm * scale;
      return <g key={s.id} transform={'translate(' + (x + (s.id === 'front' ? 0 : first + body.jointMm) * scale) + ',0)'}>
        <rect x="13" y="9" width={Math.max(3,w - 29)} height="7" rx="3" fill="#a7bbcb" />
        <rect y="13" width={w} height="41" rx="5" fill="#e6eff6" stroke="#92aabe" />
        <rect x="1" y="17" width={w - 2} height="21" rx="3" fill="#173e5c" />
        {Array.from({ length: Math.floor((w - 5) / 18) }, (_, i) =>
          <rect key={i} x={3 + i * 18} y="19" width="16" height="17" rx="1.5" fill={i === 0 ? '#729fba' : '#447b9c'} />)}
        <path d={'M1 44h' + (w - 2) + 'v8H1z'} fill="#176bb4" />
        <path d={'M1 42h' + (w - 2)} stroke="#18b6cb" strokeWidth="2" />
        {s.stationsMm.map((at, i) => <g key={i} transform={'translate(' + at * scale + ',0)'}>
          <rect x="-9" y="16" width="18" height="38" rx="1" fill="#162f45" />
          <rect x="-7" y="18" width="14" height="33" rx="1" fill="#6193ab" />
          <path d="M0 17v35M-7 36h14" stroke="#15334e" strokeWidth="1.8" />
        </g>)}
        {s.axlesMm.map((at, i) => <g key={i}><circle cx={at * scale} cy="52" r="9" fill="#132b40" />
          <circle cx={at * scale} cy="52" r="5" fill="#b0bfca" /><circle cx={at * scale} cy="52" r="2" fill="#69829a" /></g>)}
      </g>;
    })}
  </svg>;
}

const show = (value: unknown) => (value === undefined ? '—' : JSON.stringify(value)).slice(0, 180);
export function Differences({ entries }: { entries: Difference[] }) {
  return entries.length ? <div className="difference-list">
    <small>{entries.length >= 500 ? '只显示前 500 项' : entries.length + ' 项变更'} · 修改前 → 修改后</small>
    {entries.map(row => <div key={row.path}><code>{row.path}</code><span><del>{show(row.before)}</del>
      <Icon name="arrow" size={15} /><ins>{show(row.after)}</ins></span></div>)}
  </div> : <p className="muted">没有差异</p>;
}

export function NewProject({ source, edit, close, digest, conflict }: {
  digest?: string | undefined; conflict?: boolean;
  source: StudioProject | null; edit: (draft: OrderDraft) => void; close: () => void;
}) {
  const [number, setNumber] = useState('');
  const [layout, setLayout] = useState<Customer['layout']>('solo-3');
  const [language, setLanguage] = useState<Customer['language']>('zh');
  const [flows, setFlows] = useState(() => source?.scenarios.flows.map(f => f.id) ?? []);
  const [error, setError] = useState('');
  return <Sheet title={source ? '参考新建' : '新建订单'} onClose={close}>
    <form className="order-form" onSubmit={e => {
      e.preventDefault();
      try {
        const next = source ? referenceOrder(source, number, flows) : createOrder({ number, layout, language }, resources);
        if (source && digest) next.studio.referenceDigest = digest;
        edit(new OrderDraft(next, null, true, !source ? {} : conflict ? { reason:'参考快照内容冲突' } : { project:source }));
      } catch (e) { setError(String(e)); }
    }}>
      <div className="row">
        <label className="grow">新订单号<input autoFocus required type="text" maxLength={100} placeholder="例如 DEMO-ARCH-001"
          value={number} onChange={e => setNumber(e.target.value)} /></label>
        {!source && <label>默认语言<select value={language} onChange={e => setLanguage(e.target.value === 'zh' ? 'zh' : 'en')}>
          <option value="zh">简体中文</option><option value="en">English</option>
        </select></label>}
      </div>
      {source ? <>
        <div className="reference-intro">只读参考 · {modelName(source)} · 修订 {source.manifest.revision}
          <small>{source.manifest.id} / {source.manifest.snapshot}</small></div>
        <div><h2>继承流程</h2><small>复制所选流程，保留独立用例。交付选择另行设置。</small></div>
        {source.scenarios.flows.map(f => <label key={f.id} className="check-line">
          <input type="checkbox" checked={flows.includes(f.id)} onChange={e => setFlows(e.target.checked ?
            [...flows, f.id] : flows.filter(id => id !== f.id))} />
          继承 · {f.name.zh}</label>)}
        <small>新单写入独立文件。外部依赖和参考配置需核实后试演。</small>
      </> : <>
        <div><h2>选择车型</h2><small>四种合成车型均带示例设备，可在工作台调整。</small></div>
        <div className="model-options">
          {(Object.keys(modelNames) as Customer['layout'][]).map(value => <label key={value}>
            <BusProfile body={bodyPreset(value)} />
            <span><input type="radio" name="model" checked={layout === value} onChange={() => setLayout(value)} />
              {modelNames[value]}</span>
          </label>)}
        </div>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row sheet-actions">
        <button type="button" onClick={close}>取消</button>
        <button className="primary" disabled={!number.trim()}>建立工程<Icon name="arrow" /></button>
      </div>
    </form>
  </Sheet>;
}
