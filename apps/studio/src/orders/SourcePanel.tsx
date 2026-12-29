import { useMemo, useState } from 'react';
import {
  changeSource, confirmSources, deviceRecord, directUses, impactOf, inspectBatch, installation, reconnect, replacements,
  setInstallation, type Gap, type OriginRecord, type StudioProject,
} from '@cv/project';
import { gate } from './geometry';
import { ImpactList } from './ImpactSheet';
import { Sheet } from './OrderControls';
import type { Edit } from './InitialPanel';

type Props = {
  p: StudioProject; apply: Edit; selected: string; select: (owner: string) => void;
  choices: Map<string,string>; choose: (key: string, value: string) => void;
};
export function gapKey(gap: Gap) {
  const list = gap.field.replace(
    /^(\/(?:initial\/(?:on|open|obstructed)|holds|buttons|(?:inside|outside)\/requires))\/\d+(?=$|\/id$)/, '$1');
  return JSON.stringify([gap.owner,list,gap.target]);
}
const origins = { manual: '人工填写', reference: '参考订单', template: '模板建议', specification: '资料明确' };

export function Installation({ p, selected, apply }: Pick<Props,'p' | 'selected' | 'apply'>) {
  const [editing, edit] = useState(false);
  const info = deviceRecord(p, selected);
  if (!info) return null;
  const status = installation(p, selected);
  const description = { on: '已装 · 开启', off: '已装 · 关闭', unknown: '实装未知', absent: '未配备', present: '已配备' };
  return <div className="installation">
    <strong>{info.label}</strong>
    <div className="row">
      <span className={'chip ' + (status === 'unknown' ? 'warning' : '')}>{description[status]}</span>
      {status !== 'absent' && <span>{info.quantity === null ? '数量未知' :
        (status === 'unknown' ? '记录数量 ' : '实装 ') + info.quantity}</span>}
      <button onClick={() => edit(true)}>核对实装</button>
    </div>
    {editing && <InstallationSheet p={p} selected={selected} apply={apply} close={() => edit(false)} />}
  </div>;
}

function InstallationSheet({ p, selected, apply, close }: Pick<Props,'p' | 'selected' | 'apply'> & { close: () => void }) {
  const info = deviceRecord(p, selected)!;
  const [status, setStatus] = useState(info.status);
  const [quantity, setQuantity] = useState(info.quantity === null ? '' : String(info.quantity));
  const uses = directUses(p, selected);
  const valid = !quantity || (Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0);
  return <Sheet title="核对实装" onClose={close}>
    <strong>{info.label} · {selected}</strong>
    <div className="row">
      <label>设备有无<select value={status} onChange={e => setStatus(e.target.value as typeof status)}>
        <option value="present">已配备</option><option value="absent">未配备</option><option value="unknown">资料未明</option>
      </select></label>
      <label>实装数量<input type="number" min="1" step="1" placeholder="未知请留空" disabled={status === 'absent'}
        value={quantity} onChange={e => setQuantity(e.target.value)} /></label>
    </div>
    <div className="record-block">
      <h2>影响范围 · {uses.length} 处引用</h2>
      {uses.map(r => <p key={r.path}>{r.kind} · {r.owner}{r.field}</p>)}
    </div>
    {status !== 'present' && <p className="order-issue">将停用该设备的初态输入，保留原有引用和配置供核对。未解决前暂停试演。</p>}
    {!valid && <p role="alert">请输入正整数，未知请留空。</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={!valid} onClick={() => {
        apply(() => setInstallation(p, selected, status, quantity ? Number(quantity) : null)); close();
      }}>应用实装</button></div>
  </Sheet>;
}

function ResolveLink({ p, gap, apply, choices, choose }: Pick<Props, 'p' | 'apply' | 'choices' | 'choose'> & { gap: Gap }) {
  const key = gapKey(gap);
  const target = choices.get(key) ?? '';
  const options = replacements(p, gap).map(({ id, name }) => {
    const door = p.vehicle.doors.findIndex(d => d.id === id);
    const label = door >= 0 ? gate(door) : name;
    return { id, text: label === id ? id : label + ' · ' + id };
  });
  const choice = options.find(item => item.id === target);
  if (!options.length && !target) return <p>暂无兼容且未冲突的目标。请在车身或设备中处理，或保留此项待核对。</p>;
  return <div className="row">
    <select aria-label={'替换 ' + gap.target} value={target} onChange={e => choose(key, e.target.value)}>
      {target && !choice && <option value={target} disabled>已失效，请重新选择</option>}
      <option value="">选择替换目标</option>
      {options.map(item => <option key={item.id} value={item.id}>{item.text}</option>)}
    </select>
    {choice && <output>{choice.text}</output>}
    <button disabled={!choice} onClick={() => apply(() => reconnect(p, gap, target))}>重新关联</button>
  </div>;
}

function ReviewBatch({ p, apply, close }: Pick<Props,'p' | 'apply'> & { close: () => void }) {
  const rows = inspectBatch(p);
  const allowed = rows.filter(row => !row.reason).map(row => row.id);
  const [selected, setSelected] = useState(() => new Set(allowed));
  const [basis, setBasis] = useState('');
  return <Sheet title="批量核实" onClose={close}>
    <div className="row">
      <strong>已选 {selected.size} / {rows.length}</strong>
      <button onClick={() => setSelected(new Set(allowed))}>选择所有可核实项</button>
      <button onClick={() => setSelected(new Set())}>清空</button>
    </div>
    <div className="batch-list">{rows.map(row => <label className="check-line" key={row.id}>
      <input type="checkbox" disabled={!!row.reason} checked={selected.has(row.id)} onChange={e => {
        const next = new Set(selected);
        if (e.target.checked) next.add(row.id); else next.delete(row.id);
        setSelected(next);
      }} />
      <span>{row.owner}{row.field}<small>{row.locator}</small></span>
      {row.reason && <span className="order-issue">{row.reason}</span>}
    </label>)}</div>
    <label>核实依据<input maxLength={1024} value={basis} onChange={e => setBasis(e.target.value)} /></label>
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={!selected.size || !basis.trim()} onClick={() => {
        apply(() => confirmSources(p, [...selected], basis)); close();
      }}>确认所选</button></div>
  </Sheet>;
}

function EditSource({ p, row, apply, close }: Pick<Props,'p' | 'apply'> & { row: OriginRecord; close: () => void }) {
  const [origin, setOrigin] = useState(row.origin);
  const [version, setVersion] = useState(row.version);
  const [locator, setLocator] = useState(row.locator);
  const affected = useMemo(() => impactOf(p, [row.owner]), [p, row.owner]);
  return <Sheet title="修改来源" onClose={close}>
    <p>{row.owner}{row.field}</p>
    <label>来源种类<select value={origin} onChange={e => setOrigin(e.target.value as OriginRecord['origin'])}>
      {Object.entries(origins).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </select></label>
    <label>来源版本<input value={version} maxLength={1024} onChange={e => setVersion(e.target.value)} /></label>
    <label>来源位置<input value={locator} maxLength={1024} onChange={e => setLocator(e.target.value)} /></label>
    <p className="order-issue">修改后须重新核实本对象及 {affected.length} 项关联对象。原流程与用例预期保持不变。</p>
    {!!affected.length && <ImpactList rows={affected} />}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={!version.trim() || !locator.trim()} onClick={() => {
        apply(() => changeSource(p, row.id, { origin, version, locator })); close();
      }}>应用来源</button></div>
  </Sheet>;
}

const display = (value: OriginRecord['checkedValue']) => value === null ? '未记录' :
  typeof value === 'boolean' ? value ? '是' : '否' : String(value);

export function SourcePanel({ p, apply, selected, select, choices, choose }: Props) {
  const [batch, setBatch] = useState(false);
  const [edit, setEdit] = useState<OriginRecord>();
  const [query, setQuery] = useState('');
  const [gapQuery, setGapQuery] = useState('');
  const anchor = p.devices.buttons.find(b => b.id === selected)?.mountId;
  const related = (g: Gap) => g.owner === selected || g.owner === anchor;
  const gaps = p.sources.pending.filter(g => (g.owner + g.field + ' ' + g.target + ' ' + g.expected)
    .toLowerCase().includes(gapQuery.trim().toLowerCase())).sort((a, b) => Number(related(b)) - Number(related(a)));
  const [only, setOnly] = useState(false);
  const [limit, setLimit] = useState(80);
  const pending = inspectBatch(p);
  const rows = p.sources.records.filter(r => (!only || r.state === 'pending') &&
    [r.owner, r.locator, r.current, r.note].some(s => s.toLowerCase().includes(query.trim().toLowerCase())));
  const current = p.sources.records.filter(r => r.owner === selected);
  const source = p.studio.mapping?.find(m => m.to === selected);
  return <div className="source-grid">
    <section className="panel">
      <div className="section-title">
        <h2>字段来源 · {rows.length}</h2>
        <button onClick={() => setBatch(true)} disabled={!pending.length}>批量核实</button>
      </div>
      <div className="source-filter row"><input className="grow" type="search" aria-label="检索来源" placeholder="对象、来源位置、路径"
        value={query} onChange={e => setQuery(e.target.value)} />
        <label className="check-line"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />只看待核实</label>
      </div>
      <div className="source-list">
        {rows.slice(0, limit).map(r => <button className="source-item" key={r.id} aria-pressed={selected === r.owner}
          onClick={() => select(r.owner)}>
          <span><strong>{r.owner}{r.field}</strong><small>{r.current}</small></span>
          <span>{origins[r.origin]}</span><span className={'chip ' + (r.state === 'pending' ? 'warning' : 'okay')}>
            {r.state === 'pending' ? '待核实' : '已核实'}</span>
        </button>)}
        {rows.length > limit && <button onClick={() => setLimit(limit + 80)}>继续显示</button>}
      </div>
    </section>
    <aside className="column">
      {!!p.sources.pending.length && <div className="panel pane-body">
        <div className="row">
          <h2>未决引用</h2><small>{gaps.length} / {p.sources.pending.length} · 当前对象及安装点优先</small>
        </div>
        <input type="search" aria-label="查找未决引用" placeholder="按对象、字段或失效目标查找"
          value={gapQuery} onChange={e => setGapQuery(e.target.value)} />
        <div className="issue-list" key={gapQuery + '#' + selected}>
          {gaps.map(t => <div key={t.owner + t.field} className="order-issue">
            <p>{t.owner}{t.field} → {t.target}{choices.has(gapKey(t)) && <strong> · 未应用</strong>}</p><p>{t.reason}</p>
            <button onClick={() => select(t.owner)}>定位 {t.target}</button>
            {t.owner === selected && <ResolveLink p={p} gap={t} apply={apply} choices={choices} choose={choose} />}</div>)}
        </div>
      </div>}
      <div className="panel">
        <div className="section-title"><h2>当前对象</h2></div>
        <div className="pane-body">
          <Installation p={p} selected={selected} apply={apply} />
          {source && <small>参考对象 · {source.from}</small>}
          {p.studio.previousFields?.filter(r => r.owner === selected).map(r =>
            <p key={r.id} className="order-issue">已移除 {r.current} · 原值 {display(r.checkedValue)} · {r.locator}</p>)}
          {current.map(r => <section className="record-block" key={r.id}>
            <strong>{r.current}</strong>
            <dl><dt>来源</dt><dd>{origins[r.origin]} · {r.version}</dd>
              <dt>位置</dt><dd>{r.locator}</dd>
              {r.field && <><dt>参考原值</dt><dd>{display(r.reference)}</dd>
                <dt>当前值</dt><dd>{display(r.checkedValue)}{r.overridden && ' · 已覆盖'}</dd></>}
              <dt>核实状态</dt><dd>{r.state === 'verified' ? '已核实' : '待核实'}</dd>
              <dt>依据</dt><dd>{r.note}</dd></dl>
            <button onClick={() => setEdit(r)}>修改来源</button>
          </section>)}
        </div>
      </div>
    </aside>
    {batch && <ReviewBatch p={p} apply={apply} close={() => setBatch(false)} />}
    {edit && <EditSource row={edit} p={p} apply={apply} close={() => setEdit(undefined)} />}
  </div>;
}
