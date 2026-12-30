import { useMemo, useState } from 'react';
import { type StudioProject, type Impact } from '@cv/project';
import { sourceLabels, sourceName } from './labels';
import { DetailSwitch, Sheet } from './OrderControls';

export type Proposal = { title: string; next: StudioProject; rows: Impact[]; finish?: () => void };
const kinds: Record<string,string> = {
  MountZone: '安装点', Button: '按钮设备', Obstruction: '防夹设备', Switch: '开关设备', Channel: '仪表通道',
  Buzzer: '蜂鸣器', Step: '步骤', Rule: '规则', DoorPolicy: '门策略', InputBinding: '输入关联', Scene: '场景',
  PowerPolicy: '断电策略', Expectation: '预期', VerificationCase: '验证用例', Text: '文案', Flow: '流程',
  RequestGroup: '请求组', Vehicle: '车辆', Door: '门口', Leaf: '门扇', Project: '工程', Order: '订单',
  Section: '车厢', Selection: '选择范围', FeedbackBinding: '灯光关联', SoundBinding: '声音关联',
};

// Keep the full searchable result, but only mount one page in the DOM.
const pageSize = 100;
function usePage(total:number,label:string) {
  const [offset, move] = useState(0);
  const start = offset >= total ? 0 : offset;
  const end = Math.min(total, start + pageSize);
  const controls = total > pageSize ? <div className="row">
    <button type="button" disabled={!start} onClick={()=>move(start-pageSize)}>上一页{label}</button>
    <span aria-live="polite">{start+1}–{end} / {total}</span>
    <button type="button" disabled={end===total} onClick={()=>move(end)}>下一页{label}</button>
  </div> : null;
  return {start,end,controls,reset:()=>move(0)};
}

export function RecheckList({p}:{p:StudioProject}) {
  const [filter,set] = useState('');
  const term = filter.trim();
  const names = sourceLabels(p);
  const items = p.studio.recheck ?? [];
  const found = useMemo(()=>term ? items.filter(id=>id.includes(term) || names.get(id)?.includes(term)) : items,
    [term,items,names]);
  const page = usePage(found.length,'待复验');
  return <details className="reference-intro" data-testid="recheck-list">
    <summary>待复验 · 相关流程、预期、用例与文案共 {items.length} 项</summary>
    <p>已有验证已过期。重新核实来源不会修改独立预期，也不会使原试演重新有效。</p>
    <label>筛选待复验项<input type="search" value={filter} placeholder="名称或标识"
      onChange={e=>{set(e.target.value);page.reset();}} /></label>
    {page.controls}
    {!found.length && <p role="status">没有匹配项</p>}
    <ol key={page.start} start={page.start+1}>{found.slice(page.start,page.end).map(id=>
      <li key={id}>{names.get(id) ?? '工程配置'} · <code>{id}</code></li>)}</ol>
  </details>;
}

export function ImpactList({ p, rows, next }: { p: StudioProject; rows: Impact[]; next?: StudioProject }) {
  const [filter, set] = useState('');
  const [details, show] = useState(false);
  const names = useMemo(() => {
    const index = new Map(sourceLabels(p));
    // The preview can include objects which exist only before or after the change.
    if (next) for (const [id,name] of sourceLabels(next)) if (!index.has(id)) index.set(id,name);
    return index;
  },[p,next]);
  const gaps = next?.sources.pending ?? [];
  const term = filter.trim();
  const [category,choose] = useState('');
  const counts = useMemo(()=>{
    const all = new Map<string,number>();
    if (rows.length>pageSize) for (const row of rows) all.set(row.kind,(all.get(row.kind)??0)+1);
    return all;
  },[rows]);
  const active = counts.has(category) ? category : '';
  const found = useMemo(() => !term && !active ? rows : rows.filter(r =>
    (!active || r.kind===active) && (!term ||
      [names.get(r.id), names.get(r.via), r.label, r.id, r.via, r.path, kinds[r.kind] ?? r.kind].join(' ').includes(term))),
    [rows,names,term,active]);
  const {start,end,controls,reset} = usePage(found.length,'影响');
  return <>
    {!!gaps.length && <details className="order-issue" open>
      <summary>变更后仍有 {gaps.length} 项未决引用</summary>
      <div className="impact-issues">{gaps.map(g => <p key={g.owner + g.field}>
        {sourceName(names,g)} · 原关联 {names.get(g.target) ?? '已失效'}
        {details && <small> · {g.owner}{g.field} → {g.target}</small>}
      </p>)}</div>
    </details>}
    <div className="row">
      <label className="grow">筛选影响清单<input type="search" value={filter} onChange={e => { set(e.target.value); reset(); }} placeholder="类型、名称、标识或路径" /></label>
      <DetailSwitch checked={details} change={show} />
    </div>
    {!!counts.size && <div className="row impact-kinds" role="group" aria-label="按类别筛选影响">
      <button type="button" aria-pressed={!active} onClick={()=>{choose('');reset();}}>全部 {rows.length}</button>
      {Array.from(counts,([key,count])=><button key={key} type="button" aria-pressed={active===key}
        onClick={()=>{choose(key);reset();}}>{kinds[key] ?? key} {count}</button>)}
    </div>}
    {term && <small role="status">筛选结果 · {found.length} 项</small>}
    {controls}
    <div key={active+':'+start} className="impact-list">{found.slice(start,end).map(r => <div key={r.id}>
      <strong>{kinds[r.kind] ?? r.kind}</strong>
      <span>{names.get(r.id) ?? r.label}
        <small>经 {names.get(r.via) ?? '关联对象'}</small>
        {details && <small>{r.id} · 经 {r.via} · {r.path}</small>}
      </span>
    </div>)}</div>
  </>;
}

export function ImpactSheet({ p, proposal: { title, next, rows }, accept, close }: {
  p: StudioProject; proposal: Proposal; accept: () => void; close: () => void;
}) {
  return <Sheet title="变更影响" onClose={close}>
    <div className="reference-intro">
      <h2>{title}</h2>
      <p>涉及 {rows.length} 项关联对象。请逐项检查，受影响的配置需复核，原流程预期和独立用例保留。</p>
      <p>确认后可一次撤销。未决引用可随草稿保存，修复前不能试演。</p>
    </div>
    <ImpactList p={p} next={next} rows={rows} />
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" onClick={accept}>确认变更</button></div>
  </Sheet>;
}
