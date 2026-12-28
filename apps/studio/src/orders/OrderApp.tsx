import { useEffect, useReducer, useRef, useState } from 'react';
import { Icon } from '../Icons';
import { desktop } from '../native';
import { OrderDraft, type Destination } from './draft';
import { folder, writer, type Folder } from './storage';
import { OrderLibrary } from './OrderLibrary';
import { WorkspaceSettings } from './WorkspaceSettings';
import './orders.css';

declare const __CV_NOTICES__: string;

function EditOrder({ draft, workspace, close }: {
  draft: OrderDraft; workspace: Folder | null; close: () => void;
}) {
  const [, refresh] = useReducer(n => n + 1, 0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState(draft.project.order.note);
  const [recovered, setRecovered] = useState(-1);
  const p = draft.project;
  const pending = note !== p.order.note;
  const dirty = draft.dirty || pending;
  const session = workspace?.id ?? '';
  const version = draft.version;

  async function save(mode: Destination | 'copy') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const file = await draft.save(writer(session), mode);
      if (mode === 'recovery') {
        setRecovered(version);
        setMessage('自动恢复副本已写入');
      } else {
        setMessage(!desktop ? '工程副本已生成，请核对下载文件' :
          mode === 'exchange' ? '交换副本已写入 exchange/' + file.name : '保存成功 · 已回读验证');
      }
    } catch (e) {
      setError('写入失败，请重试或另存。' + String(e).slice(0, 240));
    } finally { setBusy(false); refresh(); }
  }

  useEffect(() => {
    if (!workspace || busy || error || !draft.dirty || recovered === version) return;
    const timer = window.setTimeout(() => void save('recovery'), 1800);
    return () => clearTimeout(timer);
  }, [workspace, version, recovered, busy, error]);
  useEffect(() => {
    if (!dirty && !busy) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, busy]);

  function back() {
    if (!dirty || window.confirm('尚有未保存修改或未应用输入。确定离开当前工程？')) close();
  }

  return <main className="working-order">
    <section className="project-bar">
      <div className="row">
        <button disabled={busy} onClick={back}>返回订单库</button>
        <h1>{p.order.id}</h1><span>修订 {p.manifest.revision} · 保存 {p.manifest.workingSave}</span>
        <span className={'chip ' + (dirty ? 'warning' : '')}>{pending ? '有未应用输入' : draft.dirty ? '有未保存修改' :
          draft.original ? '已保存副本' : '原件受保护'}</span>
      </div>
      <div className="row">
        {desktop && <button onClick={() => void save('copy')} disabled={busy || pending}>另存为副本</button>}
        <button className="primary" disabled={busy || pending} onClick={() => void save('orders')}><Icon name="save" />保存工程</button>
      </div>
    </section>
    {error && <div role="alert" className="error">{error}</div>}
    <div className="order-settings panel">
      <h2>{p.order.model.zh}</h2>
      <p>{p.vehicle.doors.length} 门 · {p.devices.buttons.length} 个代表按钮 · {p.scenarios.flows.length} 条流程</p>
      <label>工程备注<textarea rows={3} maxLength={1024} value={note} onChange={e => setNote(e.target.value)} /></label>
      <div className="row">
        <button onClick={() => setNote(p.order.note)} disabled={!pending}>恢复原文</button>
        <button disabled={!note.trim() || !pending} onClick={() => {
          setNote(note.trim());
          draft.edit({ ...p, order: { ...p.order, note: note.trim() } });
          setMessage(''); refresh();
        }}>应用备注</button>
      </div>
      {p.sources.pending.map(t => <p className="order-issue" key={t.owner + t.field}>{t.owner}{t.field} → {t.target}</p>)}
    </div>
    <div className="order-message" role="status">{busy ? '正在校验写入…' : message}</div>
  </main>;
}

export function OrderApp() {
  const [current, setCurrent] = useState<Folder | null>(null);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState('');
  const notices = useRef<HTMLDialogElement>(null);
  function select(value: Folder) { setCurrent(value); setSettings(false); setError(''); }
  useEffect(() => {
    if (desktop) void folder().then(f => { if (f) select(f); }).catch(e => { setSettings(true); setError(String(e)); });
  }, []);
  return <div className="studio orders">
    <header className="mast">
      <div className="row"><Icon name="bus" size={28} /><strong>CV Scenario Studio</strong><span>工程工作台</span></div>
      <div className="row">
        <span className="connection">{desktop ? '桌面工作区' : '离线文件模式'}</span>
        {!draft && <button onClick={() => setSettings(v => !v)}>工作空间与诊断</button>}
        <button onClick={() => notices.current?.showModal()}>资源许可</button>
        <span className="edition">M4</span>
      </div>
    </header>
    <dialog ref={notices} className="notices panel" aria-label="资源许可">
      <div className="section-title"><h2>资源许可</h2><button onClick={() => notices.current?.close()}>关闭</button></div>
      <pre>{__CV_NOTICES__}</pre>
    </dialog>
    {error && <div className="error" role="alert">{error}</div>}
    {settings ? <WorkspaceSettings current={current} changed={select} close={() => setSettings(false)} /> :
      draft ? <EditOrder draft={draft} workspace={current} close={() => setDraft(null)} /> :
      <OrderLibrary current={current} edit={setDraft} />}
  </div>;
}
