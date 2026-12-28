import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icons';
import { desktop } from '../native';
import { entries, loadEntry, loadFile, readEntry, type Entry, type Area, type Folder, type Loaded } from './storage';
import { OrderDraft } from './draft';

const labels = { orders: '人工保存', backups: '上版备份', recovery: '自动恢复', unfinished: '中断暂存',
  unfinishedRecovery: '自动恢复中断', unfinishedExchange: '交换中断', exchange: '交换副本' };
type Row = { entry: Entry; loaded?: Loaded; error?: string };
const heading = (file: Loaded) => file.decoded.status === 'protected' ? file.decoded.summary : file.decoded.project.manifest;
function when(entry: Entry) { return new Date(entry.modified).toLocaleString('zh-CN', { hour12: false }); }

export function OrderLibrary({ current, edit }: { current: Folder | null; edit: (draft: OrderDraft) => void }) {
  const [recover, setRecover] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [index, setIndex] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    const areas: Area[] = recover ? ['recovery', 'unfinished', 'unfinishedRecovery', 'unfinishedExchange', 'backups'] : ['orders', 'exchange'];
    async function rebuild(id: string) {
      setBusy(true);
      setError('');
      setRows([]);
      const list: Row[] = [];
      try {
        for (const area of areas) {
          for (const entry of await entries(id, area)) {
            if (cancelled) return;
            try {
              const loaded = await loadEntry(entry, await readEntry(id, entry));
              list.push({ entry, loaded });
            } catch (e) { list.push({ entry, error: String(e).slice(0, 200) }); }
          }
        }
        if (!cancelled) { setRows(list); setIndex(0); }
      } catch (e) { if (!cancelled) setError(String(e)); }
      finally { if (!cancelled) setBusy(false); }
    }
    void rebuild(current.id);
    return () => { cancelled = true; };
  }, [current, recover, refresh]);

  async function pick(file: File) {
    setError('');
    setBusy(true);
    try {
      const loaded = await loadFile(file);
      setRows(previous => [{ entry: loaded.entry, loaded }, ...previous]);
      setIndex(0);
    } catch (e) { setError('无法打开，原件已保留。' + String(e).slice(0, 200)); }
    finally { setBusy(false); }
  }
  const row = rows[index];
  const selected = row?.loaded;
  const doc = selected?.decoded;
  const project = doc && doc.status !== 'protected' ? doc.project : null;
  function open() {
    if (!selected || !project || !doc || doc.status === 'protected') return;
    const original = doc.sourceFormat === 4 && selected.entry.area === 'orders'
      ? { name: selected.entry.name, digest: selected.digest } : null;
    edit(new OrderDraft(project, original, recover));
  }

  return <main className="shelf">
    <div className="section-title">
      <h1>{recover ? '恢复工程' : '订单库'}</h1>
      <div className="row">
        {current && <>
          <button onClick={() => setRecover(v => !v)} disabled={busy}>{recover ? '返回订单库' : '恢复工程'}</button>
          <button onClick={() => setRefresh(n => n + 1)} disabled={busy}><Icon name="retry" />重建索引</button>
        </>}
        {!recover && <button className="primary" onClick={() => picker.current?.click()} disabled={busy || desktop && !current}>
          <Icon name="open" />导入工程</button>}
      </div>
      <input hidden ref={picker} type="file" accept=".cvproj" onChange={e => {
        const f = e.target.files?.[0]; if (f) void pick(f); e.target.value = '';
      }} />
    </div>
    {error && <div role="alert" className="error">{error}</div>}
    <p className="shelf-guide">{recover ? '检查来源和保存时间。恢复只会创建新副本，不会覆盖人工保存的版本。' :
      current ? current.root : '从本机打开 .cvproj 文件。浏览器只下载副本，桌面版支持工作区和自动恢复。'}</p>
    <div className="library-grid">
      <section className="panel">
        <div className="list-legend">工程文件 <span>{busy ? '正在校验…' : rows.length + ' 份'}</span></div>
        {rows.map(({ entry, loaded }, i) => <button key={i} className="order-row" onClick={() => setIndex(i)} aria-pressed={i === index}>
          <Icon name="file" size={22} />
          <span><strong>{loaded ? heading(loaded).orderId : entry.name}</strong>
            <small>{labels[entry.area as keyof typeof labels]} · {when(entry)}</small></span>
          <small>{loaded ? '修订 ' + heading(loaded).revision + ' · 保存 ' + heading(loaded).workingSave : '无法读取'}</small>
        </button>)}
        {!rows.length && !busy && <div className="order-empty"><Icon name={recover ? 'clock' : 'bus'} size={45} />
          <h2>{recover ? '没有恢复副本' : '还没有订单'}</h2>
          {!recover && <p>导入一份工程，检查版本和来源后再编辑。</p>}
        </div>}
      </section>
      <aside className="panel order-detail">
        {row ? <>
          <small>{labels[row.entry.area as keyof typeof labels]} · {when(row.entry)}</small>
          <h2>{selected ? heading(selected).orderId : '文件已保护'}</h2>
          <p>{row.entry.name} · {row.entry.bytes.toLocaleString()} B</p>
          {row.error && <p role="alert" className="error">{row.error}</p>}
          {selected && <dl>
            <dt>工程身份</dt><dd>{heading(selected).id}</dd>
            <dt>工作快照</dt><dd>{heading(selected).snapshot}</dd>
            {project && <><dt>车型</dt><dd>{project.order.model.zh}</dd>
              <dt>配置</dt><dd>{project.vehicle.doors.length} 门 · {project.devices.buttons.length} 按钮 · {project.scenarios.flows.length} 流程</dd>
              <dt>父来源</dt><dd>{project.manifest.parent?.snapshot ?? '无'}</dd></>}
          </dl>}
          {doc?.status === 'protected' && <strong>只读摘要 · 禁止覆盖</strong>}
          {doc?.issues.map((issue, n) => <p className="order-issue" key={n}>{issue}</p>)}
          {project && <button className="primary" disabled={busy} onClick={open}>
            {recover ? '恢复为新副本' : '打开工程'}<Icon name="arrow" /></button>}
        </> : <><h2>工程摘要</h2><p>选中工程后查看车型、保存版本和待处理问题。</p></>}
      </aside>
    </div>
  </main>;
}
