import { useMemo, useState } from 'react';
import type { Source } from '@cv/core';
import {
  affectedChecks, applyDelays, delayKey, delayMatrix, openSources, planDelays, type DelayCell,
  type DelayEdit, type ReferenceCopy, type StudioProject,
} from '@cv/project';
import { gate } from './geometry';
import { objectName } from './labels';
import { Sheet } from './OrderControls';
import type { Edit } from './InitialPanel';
import './parameters.css';

export const sourceLabel = { manual:'手动', inside:'车内', outside:'车外' };
const origin = { reference:'参考订单', specification:'资料明确', template:'模板建议', manual:'人工填写' };
export const clockLabel = (ms?: number | null) => ms == null ? '手动关闭' : ms / 1000 + ' 秒';
const name = (p:StudioProject, door:string) => {
  const index = p.vehicle.doors.findIndex(d => d.id === door);
  return index < 0 ? '原门区待关联' : gate(index);
};

export function PolicySummary({p,door}: { p: StudioProject; door:string }) {
  const policy = p.rules.policies.find(r => r.door === door);
  if (!policy) return null;
  return <div className="policy-summary" data-testid="door-strategy">
    <strong>关门策略 · {name(p,door)}</strong>
    {openSources.map(s => <span key={s}>{sourceLabel[s]} {clockLabel(policy[s].close?.ms)}</span>)}
  </div>;
}

type Staged = { row:DelayCell; value:string; button?:string };
const inputId = (cell:DelayCell, button?:string) => delayKey(cell) + '/' + (button ?? '');
const input = (row:DelayCell,value:string,button?:string): Staged => ({row,value,...(button && {button})});
function editsFor(inputs: Staged[]): DelayEdit[] {
  return inputs.map(({row,button,value}) => {
    if (!/^\d+(?:\.\d{1,3})?$/.test(value.trim())) throw Error('请输入有效秒数，最多三位小数');
    const ms = Math.round(Number(value) * 1000);
    return { policy:row.policy, door:row.door, source:row.source, value:ms, ...(button && {button}) };
  });
}

type Props = { p:StudioProject; selected:string; select:(id:string)=>void; apply:Edit; pending:(v:boolean)=>void; reference:ReferenceCopy };
export function DelayPanel({p,selected,select,apply,pending,reference}:Props) {
  const [side,setSide] = useState<Source>('outside');
  const [mode,setMode] = useState('按门');
  const [batch,setBatch] = useState('');
  const [inputs,stage] = useState(new Map<string,Staged>());
  const [review,show] = useState<DelayEdit[]>();
  const [error,fail] = useState('');
  const cells = useMemo(() => delayMatrix(p,reference.project),[p,reference]);
  const active = cells.find(r => r.buttons.includes(selected)) ??
    cells.find(r => (r.door === selected || r.policy === selected) && r.source === side) ??
    cells.find(r => r.source === side && !r.reason) ?? cells[0];
  const buttons = useMemo(() => new Map(p.devices.buttons.map(b => [b.id,b.name.zh])),[p]);
  const plan = review && planDelays(p,review,reference.project);
  const doors = p.vehicle.doors;
  const byButton = mode === '按按钮';
  const bySource = mode === '按来源';

  function update(next:Map<string,Staged>) {
    pending(next.size > 0); stage(next); fail('');
  }
  function reset() { update(new Map()); show(undefined); setBatch(''); }
  function confirm() {
    if (!review) return;
    try {
      const q = applyDelays(p,review,reference.project);
      apply(() => q);
      reset();
    } catch (e) { fail(String(e)); show(undefined); }
  }
  function field(r:DelayCell,button?:string) {
    const key = inputId(r,button);
    const v = inputs.get(key);
    const label = button ? buttons.get(button)! : name(p,r.door) + sourceLabel[r.source];
    const record = r.provenance;
    return <div className="delay-field" data-active={r === active} key={key}>
      <div className="row">
        <input aria-label={label + '延时（秒）'} inputMode="decimal" disabled={!!r.reason}
          value={v?.value ?? (r.ms ? String(r.ms / 1000) : '')} placeholder="手动"
          onFocus={() => {
            setSide(r.source);
            select(button ?? (r.buttons.includes(selected) ? selected : r.door));
          }}
          onChange={e => {
            const next = new Map(inputs);
            if (e.target.value === String((r.ms ?? 0)/1000)) next.delete(key);
            else next.set(key,input(r,e.target.value,button));
            update(next);
          }}/>
        <small>{r.ms ? '秒' : '关闭'}</small>
      </div>
      <small className={v || record?.state === 'pending' ? 'attention' : ''}>{r.reason ||
        [v && '未应用',record?.overridden ? '已覆盖' : record?.origin === 'reference' ? '继承' : record && origin[record.origin],
          record?.state === 'pending' && '待核实'].filter(Boolean).join(' · ')}</small>
    </div>;
  }
  function restore(value:'reference'|'basis') {
    if (active) show([{ door:active.door, policy:active.policy, source:active.source, value }]);
  }
  const locked = !!inputs.size || !!active?.reason;
  return <div className="parameters" aria-label="关门延时">
    <section className="panel">
      <div className="section-title">
        <h2>关门延时</h2>
        <div className="row">{['按门','按来源','按按钮'].map(v =>
          <button key={v} aria-pressed={mode === v} onClick={() => setMode(v)}>{v}</button>)}</div>
      </div>
      <div className="pane-body">
        <div className="row batch-entry">
          <label>开门来源<select value={side} onChange={e => setSide(e.target.value as Source)}>
            {openSources.map(s => <option key={s} value={s}>{sourceLabel[s]}</option>)}</select></label>
          <label>批量秒数<input inputMode="decimal" placeholder="如 3.5" value={batch} onChange={e => setBatch(e.target.value)} /></label>
          <button disabled={!batch} onClick={() => {
            const next = new Map(inputs);
            for (const r of cells) if (r.source === side) next.set(inputId(r),input(r,batch));
            update(next);
          }}>填入同来源</button>
        </div>
        <div className="matrix-scroll">
          <table className="policy-matrix">
            {byButton ? <>
              <thead><tr><th>触发按钮</th><th>目标门</th><th>来源</th><th>关门延时</th></tr></thead>
              <tbody>{cells.flatMap(r => r.buttons.map(id => <tr key={inputId(r,id)}>
                <th><button aria-pressed={selected === id} onClick={() => select(id)}>{buttons.get(id)}</button></th>
                <td>{name(p,r.door)}</td><td>{sourceLabel[r.source]}</td><td>{field(r,id)}</td></tr>))}</tbody>
            </> : bySource ? <>
              <thead><tr><th>来源</th>{doors.map((d,i) => <th key={d.id}>{gate(i)}</th>)}</tr></thead>
              <tbody>{openSources.map(s => <tr key={s}><th>{sourceLabel[s]}</th>{doors.map(d => <td key={d.id}>
                {cells.filter(r => r.door === d.id && r.source === s).map(r => field(r))}</td>)}</tr>)}</tbody>
            </> : <>
              <thead><tr><th>门区</th>{openSources.map(s => <th key={s}>{sourceLabel[s]}</th>)}</tr></thead>
              <tbody>{doors.map((d,i) => <tr key={d.id}><th><button onClick={() => select(d.id)}>{gate(i)}</button></th>
                {openSources.map(s => <td key={s}>{cells.filter(r => r.door === d.id && r.source === s).map(r => field(r))}</td>)}</tr>)}</tbody>
            </>}
          </table>
        </div>
        {byButton && <small>仅列沿输入关联可定位到逐门开门策略的按钮。相同门和来源共用一个字段。</small>}
        {error && <p className="order-issue" role="alert">{error}</p>}
        <div className="row"><span className="grow">已填 {inputs.size} 处</span>
          <button disabled={!inputs.size} onClick={reset}>清空输入</button>
          <button className="primary" disabled={!inputs.size} onClick={() => {
            try {
              const edits = editsFor([...inputs.values()]);
              planDelays(p,edits,reference.project);
              show(edits);
            } catch (e) { fail(String(e)); }
          }}>核对修改</button>
        </div>
      </div>
    </section>
    {active && <aside className="panel">
      <div className="section-title"><h2>{name(p,active.door)} · {sourceLabel[active.source]}</h2><small>已应用</small></div>
      <div className="pane-body">
        <strong className="delay-value">{clockLabel(active.ms)}</strong>
        <dl>
          <dt>资料来源</dt><dd>{active.provenance ? origin[active.provenance.origin] : '待核实'}</dd>
          <dt>版本</dt><dd>{active.provenance?.version}</dd>
          <dt>输入按钮</dt><dd>{active.buttons.map(b => buttons.get(b)).join('、') || '无'}</dd>
          <dt>参考订单</dt><dd>{active.original ? clockLabel(active.original) : reference.reason ??
            (p.studio.reference ? '缺少匹配的参考字段或映射' : '空白新单，无参考快照')}</dd>
          <dt>字段依据</dt><dd>{active.basis ? clockLabel(active.basis) : '未留存原值'}</dd>
        </dl>
        {active.reason && <p className="order-issue">{active.reason}</p>}
        <button disabled={locked || !active.original || active.original === active.ms} onClick={() => restore('reference')}>恢复参考订单值</button>
        <button disabled={locked || !active.basis || active.basis === active.ms} onClick={() => restore('basis')}>恢复字段依据值</button>
        <small>恢复会新增一笔编辑。撤销、重做始终作用于整笔编辑。</small>
      </div>
    </aside>}
    {plan && <Sheet title="核对关门延时" onClose={() => show(undefined)}>
      <p className="reference-intro">{plan.changes} 项改动，按门和来源合并相同字段。确认后重新核实来源，相关流程待复验，保留原预期。</p>
      {plan.rows.map(r => {
        const a = r.entries[0]!;
        const affected = !r.reason ? affectedChecks(p,[a.policy]).filter(i=>i.kind === 'Flow') : [];
        return <div key={r.key} className="delay-review">
          <strong>{name(p,a.door)} · {sourceLabel[a.source]}　{clockLabel(r.cell?.ms)} → {r.values.map(ms=>clockLabel(ms)).join(' / ')}</strong>
          <small>{typeof a.value === 'number' ? '录入' : a.value === 'basis' ? '依据原值' : '参考修订 ' + p.studio.reference?.revision}
            {' · '}{r.entries.map(e => e.button ? buttons.get(e.button) : '门策略').join('、')}</small>
          {r.reason ? <p className="order-issue">{r.reason}</p> :
            <p>影响 {r.cell?.buttons.map(b => buttons.get(b)).join('、') || '此门策略'}　{affected.map(i=>objectName(p,i.id)).join('、')}</p>}
        </div>;
      })}
      <div className="row sheet-actions"><button onClick={reset}>取消整批</button>
        <button onClick={() => show(undefined)}>返回修改</button>
        <button className="primary" disabled={plan.conflict || !plan.changes} onClick={confirm}>确认套用</button>
      </div>
    </Sheet>}
  </div>;
}
