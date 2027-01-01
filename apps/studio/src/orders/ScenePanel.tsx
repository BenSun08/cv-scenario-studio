import { useState } from 'react';
import { byId, type SceneCode } from '@cv/core';
import { availableScenes, configureScene, impactOf, type StudioProject } from '@cv/project';
import { objectName } from './labels';
import { areas, gate } from './geometry';
import { Sheet } from './OrderControls';
import type { Proposal } from './ImpactSheet';

type Row = ReturnType<typeof availableScenes>[number];
type Props = {
  p: StudioProject; offer: (next: Proposal) => void; locate: (id: string) => void; close: () => void;
};

function Configure({ p, row, offer, close }: Omit<Props,'locate'> & { row: Row }) {
  const [chosen, choose] = useState(row.buttons);
  const [error, setError] = useState('');
  function apply() {
    try {
      const next = configureScene(p, row.id, chosen);
      offer({ title: row.id + ' · ' + (chosen.length ? '调整代表按钮' : '停用场景'), next, rows: impactOf(p,[row.id]) });
      close();
    } catch (e) { setError(String(e).slice(0,210)); }
  }
  return <Sheet title={row.id + ' · ' + row.name.zh} onClose={close}>
    <p>每种独立逻辑选一个代表，数量另行核对。取消所有选择将停用本场景。</p>
    <div className="batch-list">{[...new Set([...row.candidates, ...row.buttons])].map(id => {
      const b = p.devices.buttons.find(b => b.id === id);
      const m = p.vehicle.mounts.find(m => m.id === b?.mountId);
      const enabled = row.candidates.includes(id);
      return <label className="check-line" key={id}>
        <input type="checkbox" data-device-id={id} aria-label={'代表 ' + (b?.name.zh ?? objectName(p,id))} checked={chosen.includes(id)} disabled={!enabled && !chosen.includes(id)}
          onChange={e => choose(e.target.checked ? [...chosen,id] : chosen.filter(key => key !== id))} />
        <span>{b ? b.name.zh + ' · ' + (b.quantity ?? '未知') + ' 件' : objectName(p,id)}</span>
        <small>{enabled && m ? gate(p.vehicle.doors.findIndex(d => d.id === m.door)) + ' · ' + areas[m.mount] : '需重新关联'}</small>
      </label>;
    })}</div>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={JSON.stringify(chosen) === JSON.stringify(row.buttons)} onClick={apply}>核对场景</button></div>
  </Sheet>;
}

export function ScenePanel({ p, offer, locate, wording, selected }: Omit<Props,'close'> & {wording:(id:string)=>void;selected:string}) {
  const [edit, open] = useState<SceneCode>();
  const rows = availableScenes(p);
  return <section className="panel">
    <div className="section-title">
      <h2>场景和代表位置</h2><small>当前启用 {p.scenarios.scenes.length} 项 · 同一实物可供多个场景使用</small>
    </div>
    <div className="scene-choices">{rows.map(row => <article key={row.id} data-enabled={row.enabled}>
      <div className="row">
        <strong>{row.id}</strong><span className="grow">{row.name.zh}</span>
        {row.enabled && <button aria-pressed={row.id===selected} aria-label={'文案 '+row.id} onClick={()=>wording(row.id)}>文案</button>}
        <button aria-label={'配置 ' + row.id} disabled={!row.enabled && !row.candidates.length}
          onClick={() => open(row.id)}>{row.enabled ? '编辑' : '启用'}</button>
      </div>
      <div className="row">
        {row.buttons.map(id => <button key={id} title="查看代表位置与外观" onClick={() => locate(id)}>
          {p.devices.buttons.find(b => b.id === id)?.name.zh ?? objectName(p,id)} ↗</button>)}
        {!row.enabled && <small>{row.candidates.length ? '未启用 · ' + row.candidates.length + ' 个可选代表' :
          ['S11','S12'].includes(row.id) && !p.vehicle.layout.startsWith('artic') ? '本车没有后厢' : '没有适用的已装设备'}</small>}
      </div>
    </article>)}</div>
    {edit && <Configure p={p} row={byId(rows,edit)} offer={offer} close={() => open(undefined)} />}
  </section>;
}
