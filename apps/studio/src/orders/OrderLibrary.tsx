import { useEffect, useMemo, useRef, useState } from 'react';
import {
  archiveReceipt, compareOrders, comparisonRank, continueRevision, listOrders, orderIdentity, relations, snapshotDigest, summarizeOrder,
  type OrderSummary, type SearchFilter, type ReferenceCopy, type StudioProject,
} from '@cv/project';
import { Icon } from '../Icons';
import { desktop } from '../native';
import { entries, loadEntry, loadFile, readEntry, type Entry, type Area, type Folder, type Loaded } from './storage';
import { blocker } from './TrialNotice';
import { OrderDraft } from './draft';
import { BusProfile, Differences, NewProject, Sheet } from './OrderControls';

const labels = { orders: '人工保存', backups: '上版备份', recovery: '自动恢复', unfinished: '中断暂存',
  unfinishedRecovery: '自动恢复中断', unfinishedExchange: '交换中断', exchange: '交换副本', archive: '合成归档' };
const recovery: Area[] = ['recovery', 'unfinished', 'unfinishedRecovery', 'unfinishedExchange', 'backups'];
type Row = {
  entry: Entry; summary?: OrderSummary; error?: string; digest?: string; orderId?: string;
  identity?: ReturnType<typeof orderIdentity> & { content: string };
  load?: () => Promise<Loaded>;
};
type Comparison = ReturnType<typeof compareOrders> & { other: string };
type Inspection = { row: Row; peer: Row | undefined; file: Loaded; compare?: Comparison; comparisonError?: string };
type Failure = { message: string; reason: string };
function FileIssue({ message, reason }: Failure) {
  return <div role="alert" className="order-issue">
    <p>{message}</p>
    <details key={reason}><summary>查看诊断详情</summary>{reason.slice(0, 200)}</details>
  </div>;
}

const shortDigest = (row: Row) => row.digest?.slice(0, 12);
const heading = (file: Loaded) => file.decoded.status === 'protected' ? file.decoded.summary : file.decoded.project.manifest;
function when(entry: Entry) { return new Date(entry.modified).toLocaleString('zh-CN', { hour12: false }); }
async function indexRow(file: Loaded, read: () => Promise<Loaded>): Promise<Row> {
  const { entry, decoded, digest } = file;
  const row: Row = { entry, orderId: heading(file).orderId, digest, load: async () => {
    const fresh = await read();
    if (fresh.digest !== digest) throw Error('索引之后文件已变化，请重建索引后再打开');
    return fresh;
  } };
  if (decoded.status !== 'protected') {
    row.summary = summarizeOrder(decoded.project, new Date(entry.modified).toISOString());
    row.identity = { ...orderIdentity(decoded.project), content: await snapshotDigest(decoded.project) };
  }
  return row;
}

function FilterBar({ filter, set }: { filter: SearchFilter; set: (filter: SearchFilter) => void }) {
  const input = (key: 'number' | 'model' | 'device' | 'feature' | 'after' | 'before', label: string, type = 'search') =>
    <label>{label}<input type={type} aria-label={'按' + label} value={filter[key] ?? ''} placeholder="不限"
      onChange={e => set({ ...filter, [key]: e.target.value })} /></label>;
  return <section className="panel order-filters" aria-label="检索订单">
    {input('number','订单号')}{input('model','车型')}
    <label>门数<select aria-label="按门数" value={filter.doors ?? 0} onChange={e => set({ ...filter, doors: Number(e.target.value) })}>
      <option value={0}>不限</option>{[2,3,4].map(n => <option key={n} value={n}>{n} 门</option>)}
    </select></label>
    {input('device','设备')}{input('feature','功能')}{input('after','起始日期','date')}{input('before','截止日期','date')}
    <button onClick={() => set({})}>清除筛选</button>
  </section>;
}

export type Imports = Map<string, Row>;
export function OrderLibrary({ current, edit, imports }: {
  current: Folder | null; edit: (draft: OrderDraft) => void; imports: Imports;
}) {
  const [recover, setRecover] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [selection, setSelection] = useState<Row>();
  const [choice, choose] = useState<{ row: Row; peer: Row }>();
  const [inspection, setInspection] = useState<Inspection>();
  const [readError, setReadError] = useState('');
  const [filter, setFilter] = useState<SearchFilter>({});
  const [dialog, setDialog] = useState<'blank' | 'reference' | 'compare'>();
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure>();
  const [notice, setNotice] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  // A newly imported file needs decoding once. A later comparison must reread both inputs.
  const fresh = useRef<Loaded | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    const areas: Area[] = recover ? recovery : ['orders', 'exchange', 'archive'];
    async function rebuild() {
      setBusy(true);
      setError(undefined); setNotice(''); setSelection(undefined); setFilter({});
      setRows([]);
      fresh.current = undefined;
      const list: Row[] = [];
      try {
        if (current) for (const area of areas) {
          let files: Entry[];
          try { files = await entries(current.id, area); }
          catch (e) {
            if (!cancelled) setError({ message: '无法读取“' + labels[area] + '”，请检查工作区后重建索引。', reason: String(e) });
            continue;
          }
          for (const entry of files) {
            if (cancelled) return;
            try {
              if (area === 'archive') {
                const json = new TextDecoder('utf-8', { fatal: true }).decode(await readEntry(current.id, entry));
                list.push({ entry, summary: archiveReceipt(json) });
              } else {
                const read = async () => loadEntry(entry, await readEntry(current.id, entry));
                const file = await read();
                if (cancelled) return;
                if (!list.length) fresh.current = file;
                list.push(await indexRow(file, read));
              }
            } catch (e) { list.push({ entry, error: String(e).slice(0, 200) }); }
          }
        }
        if (!recover) for (const [digest, row] of imports) {
          if (!list.some(r => r.digest === digest)) list.push(row);
        }
        if (!cancelled) setRows(list);
      } finally { if (!cancelled) setBusy(false); }
    }
    void rebuild();
    return () => { cancelled = true; };
  }, [current, imports, recover, refresh]);

  async function pick(file: File) {
    setError(undefined); setNotice(''); setFilter({});
    setBusy(true);
    try {
      const loaded = await loadFile(file);
      const existing = rows.find(row => row.digest === loaded.digest);
      if (existing) {
        setSelection(existing);
        setNotice('同一副本，已定位到订单库中的文件');
        return;
      }
      const row = await indexRow(loaded, () => loadFile(file));
      imports.set(loaded.digest, row);
      fresh.current = loaded;
      setRows(previous => [row, ...previous]);
      setSelection(row);
    } catch (e) {
      setError({ message: '无法打开，原件已保留。请选择完整且不超过 128 MiB 的 .cvproj 工程，或使用备份。', reason: String(e) });
    }
    finally { setBusy(false); }
  }
  const filtered = Object.values(filter).some(Boolean);
  const visible = !filtered ? rows : rows.filter(row => row.summary && listOrders([row.summary], filter).length > 0);
  const row = selection && visible.includes(selection) ? selection : visible[0];
  const peers = useMemo(() => {
    const identity = row?.identity;
    if (!row || !identity) return [];
    return rows.flatMap(peer => {
      if (peer === row || !peer.identity || !peer.load) return [];
      const rank = comparisonRank(peer.identity, identity, peer.entry.name === row.entry.name, peer.identity.content === identity.content);
      return rank === null ? [] : [{ peer, rank }];
    }).sort((a,b) => a.rank - b.rank).map(r => r.peer);
  }, [row, rows]);
  const other = choice && choice.row === row && peers.includes(choice.peer) ? choice.peer : peers[0];
  useEffect(() => {
    let cancelled = false;
    setInspection(undefined);
    setReadError('');
    if (row?.load) {
      const inspect = async () => {
        const first = fresh.current;
        fresh.current = undefined;
        const selected = first?.entry === row.entry ? first : await row.load!();
        if (cancelled) return;
        const doc = selected.decoded;
        const result: Inspection = { row, peer: other, file: selected };
        if (!other?.load || doc.status === 'protected') { setInspection(result); return; }
        try {
          const before = await other.load();
          if (cancelled) return;
          if (before.decoded.status === 'protected') throw Error('对照副本只读');
          setInspection({ ...result, compare: {
            ...compareOrders(before.decoded.project, doc.project, before.entry.name === selected.entry.name), other: before.entry.name,
          } });
        } catch (e) {
          if (!cancelled) setInspection({ ...result, comparisonError: String(e) });
        }
      };
      void inspect().catch(e => { if (!cancelled) setReadError(String(e)); });
    }
    return () => { cancelled = true; };
  }, [row, other]);
  const selected = inspection?.row === row && inspection?.peer === other ? inspection?.file : undefined;
  const compare = selected && inspection?.compare;
  const doc = selected?.decoded;
  const project = doc && doc.status !== 'protected' ? doc.project : null;
  function conflicting(id: string, snapshot: string) {
    return new Set(rows.filter(r => r.identity?.id === id && r.identity.snapshot === snapshot)
      .map(r => r.identity!.content)).size > 1;
  }
  async function resolveReference(p: StudioProject): Promise<ReferenceCopy> {
    const ref = p.studio.reference;
    if (!ref) return {};
    const match = rows.find(r => r.identity?.id === ref.project && r.identity.snapshot === ref.snapshot);
    if (!match?.load) return { reason:'请先将原参考快照导入订单库，再重开本工程' };
    if (conflicting(ref.project,ref.snapshot) || p.studio.referenceDigest && p.studio.referenceDigest !== match.identity!.content)
      return { reason:'参考快照内容冲突' };
    try {
      const doc = (await match.load()).decoded;
      if (doc.status !== 'protected' && doc.project.manifest.revision === ref.revision) return { project:doc.project };
    } catch { /* The indexed copy changed or was moved. Keep the draft usable. */ }
    return { reason:'参考快照不可读或修订不匹配，请重新导入' };
  }
  async function open(revise = false) {
    if (!selected || !project || !doc || doc.status === 'protected') return;
    const original = doc.sourceFormat === 4 && selected.entry.area === 'orders' && !revise ?
      { name: selected.entry.name, digest: selected.digest } : null;
    try {
      setBusy(true);
      const ref = await resolveReference(project);
      edit(new OrderDraft(revise ? continueRevision(project) : project, original, recover || revise, ref));
    } catch (e) { setError({ message: '打开工程失败，请重新核对文件后再试。', reason: String(e) }); }
    finally { setBusy(false); }
  }
  const close = () => setDialog(undefined);
  return <main className="shelf">
    <div className="section-title">
      <h1>{recover ? '恢复工程' : '订单库'}</h1>
      <div className="row">
        {current && <>
          <button onClick={() => setRecover(v => !v)} disabled={busy}>{recover ? '返回订单库' : '恢复工程'}</button>
          <button onClick={() => setRefresh(n => n + 1)} disabled={busy}><Icon name="retry" />重建索引</button>
        </>}
        {!recover && <>
          <button onClick={() => picker.current?.click()} disabled={busy || desktop && !current}><Icon name="open" />导入工程</button>
          <button className="primary" onClick={() => setDialog('blank')} disabled={desktop && !current}>
            <Icon name="file" />新建订单</button>
        </>}
      </div>
      <input hidden disabled={busy} ref={picker} type="file" accept=".cvproj" onChange={e => {
        const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '';
      }} />
    </div>
    {error && <FileIssue {...error} />}
    {notice && <p role="status" className="order-message">{notice}</p>}
    <p className="shelf-guide">{recover ? '检查来源和保存时间。恢复只会创建新副本，不会覆盖人工保存的版本。' :
      current ? current.root : '从本机打开 .cvproj 文件。浏览器只下载副本，桌面版支持工作区和自动恢复。'}</p>
    {!recover && <FilterBar filter={filter} set={setFilter} />}
    <div className="library-grid">
      <section className="panel">
        <div className="list-legend">工程文件 <span>{busy ? '正在校验…' : visible.length + ' 份'}</span></div>
        {visible.map((item, i) => {
          const { entry, summary } = item;
          return <button key={i} className="order-row" onClick={() => setSelection(item)} aria-pressed={row === item}>
            {summary ? <BusProfile body={summary.sections} /> : <Icon name="file" size={22} />}
            <span><strong>{summary?.number ?? item.orderId ?? entry.name}</strong>
              {summary && <span>{summary.model}</span>}
              <small>{labels[entry.area]} · {when(entry)}</small>
              {item.digest && <small title={item.digest}>{shortDigest(item)} · {entry.name}</small>}
            </span>
            <small>{summary ? '修订 ' + summary.revision + ' · 保存 ' + summary.workingSave :
              item.orderId ? '受保护' : '无法读取'}</small>
          </button>;
        })}
        {!visible.length && !busy && <div className="order-empty">
          <Icon name={recover ? 'clock' : 'bus'} size={45} />
          <h2>{recover ? '没有恢复副本' : filtered ? '没有匹配的订单' : '还没有订单'}</h2>
          {!recover && !filtered && <p>新建订单，或导入一份工程开始编辑。</p>}
        </div>}
      </section>
      <aside className="panel order-detail">
        {row ? <>
          <small>{labels[row.entry.area]} · {when(row.entry)}</small>
          <h2>{row.summary?.number ?? row.orderId ?? '文件已保护'}</h2>
          <p>{row.entry.name} · {row.entry.bytes.toLocaleString()} B</p>
          {row.error && <FileIssue message="文件不可读。请检查工作区或使用备份。" reason={row.error} />}
          {(row.summary || selected) && <dl>
            <dt>工程身份</dt><dd>{row.summary?.project ?? heading(selected!).id}</dd>
            <dt>工作快照</dt><dd>{row.summary?.snapshot ?? heading(selected!).snapshot}</dd>
            {row.summary && <><dt>车型</dt><dd>{row.summary.model}</dd>
              <dt>配置</dt><dd>{row.summary.doors} 门 · {row.summary.buttons} 按钮 · {row.summary.flows} 流程</dd></>}
            {project && <><dt>父来源</dt><dd>{project.manifest.parent?.snapshot ?? '无'}</dd></>}
          </dl>}
          {row.entry.area === 'archive' && <p>合成归档清单 · 仅供检索</p>}
          {doc?.status === 'protected' && <strong>只读摘要 · 禁止覆盖</strong>}
          {other && peers.length > 1 && <label>对照副本
            <select aria-label="对照副本" value={peers.indexOf(other)} onChange={e =>
              choose({ row, peer: peers[Number(e.target.value)]! })}>
              {peers.map((peer, i) => <option key={i} value={i}>
                {shortDigest(peer)} · {peer.entry.name} · {peer.identity!.snapshot} · {labels[peer.entry.area]}
              </option>)}
            </select>
          </label>}
          {readError && <FileIssue message="所选文件不可用。请重新导入或重建索引。" reason={readError} />}
          {other && !selected && !readError && <p role="status">正在核对副本…</p>}
          {selected && inspection?.comparisonError && <FileIssue message="对照副本不可用。请重新导入或重建索引。" reason={inspection.comparisonError} />}
          {compare && <div className="comparison"><strong>{relations[compare.relation]}</strong>
            <button onClick={() => setDialog('compare')}>查看差异</button></div>}
          {doc?.status === 'pending' && <div className="order-issue" key={doc.project.manifest.snapshot}>
            <p>{blocker(doc.project)?.message ?? '工程有待核对的配置。'}打开工程后可逐项处理。</p>
            <details><summary>查看工程详情</summary>
              {doc.issues.slice(0,3).map((issue,n) => <p key={n}>{issue}</p>)}
              {doc.issues.length > 3 && <small>共 {doc.issues.length} 项，列出前 3 项</small>}
            </details>
          </div>}
          {doc?.status === 'protected' && <>
            {doc.issues.slice(0,3).map((issue,n) => <p className="order-issue" key={n}>{issue}</p>)}
            <p>保留原件，向提供方索取含所列精确版本与能力的兼容程序包。在独立目录试开副本，补齐后重建索引。</p>
            {doc.issues.length > 3 && <details>
              <summary>其余 {doc.issues.length - 3} 项缺失依赖</summary>
              {doc.issues.slice(3).map((issue,i)=><p key={i}>{issue}</p>)}
            </details>}
          </>}
          {project && <>
            <button className="primary" disabled={busy} onClick={() => open()}>
              {recover ? '恢复为新副本' : '打开工程'}<Icon name="arrow" /></button>
            {!recover && <div className="row">
              <button className="grow" onClick={() => setDialog('reference')}>参考新建</button>
              <button className="grow" onClick={() => open(true)}>继续修订</button>
            </div>}
          </>}
        </> : <><h2>工程摘要</h2><p>选中工程后查看车型、保存版本和待处理问题。</p></>}
      </aside>
    </div>
    {dialog === 'compare' && compare && <Sheet title="比较" onClose={close}>
      <h2>{relations[compare.relation]}</h2>
      <p>{compare.other} → {row?.entry.name}</p>
      {other && row && <small>文件摘要 · SHA-256 前 12 位　{shortDigest(other)} → {shortDigest(row)}</small>}
      <Differences entries={compare.differences} />
    </Sheet>}
    {(dialog === 'blank' || dialog === 'reference' && project) &&
      <NewProject digest={row?.identity?.content} conflict={!!row?.identity && conflicting(row.identity.id,row.identity.snapshot)}
        source={dialog === 'reference' ? project : null} close={close} edit={edit} />}
  </main>;
}
