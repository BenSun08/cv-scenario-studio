import { useEffect, useReducer, useRef, useState } from 'react';
import { changes, compareOrders, orderNumber, ProjectSizeError, relations } from '@cv/project';
import { Icon } from '../Icons';
import { desktop } from '../native';
import { OrderDraft, type Destination } from './draft';
import { entries, folder, loadEntry, readEntry, setGuard, writer, type Folder } from './storage';
import { OrderLibrary, type Imports } from './OrderLibrary';
import { WorkspaceSettings } from './WorkspaceSettings';
import { Differences, Sheet, SheetGuard } from './OrderControls';
import { InitialPanel, type Edit } from './InitialPanel';
import type { EntryPoint } from './AddDeviceSheet';
import { ButtonSheet } from './ButtonSheet';
import { DelayPanel } from './DelayPanel';
import { DoorPanel } from './DoorPanel';
import { DevicePanel } from './DevicePanel';
import { RecheckList } from './ImpactSheet';
import { WordPanel, type WordIntent } from './WordPanel';
import { ValidationPanel } from './validation/ValidationPanel';
import { FlowPanel } from './flows/FlowPanel';
import { LogicPanel } from './LogicPanel';
import { PathPanel } from './PathPanel';
import { RequestPanel } from './RequestPanel';
import { TrialPanel } from './TrialPanel';
import { objectName } from './labels';
import { VehiclePanel } from './VehiclePanel';
import { SourcePanel, gapKey } from './SourcePanel';
import './orders.css';
import './workbench.css';

declare const __CV_NOTICES__: string;
const tabs = ['订单与初态', '车辆与门', '设备与场景', '参数矩阵', '请求与反馈', '车门控制', '业务规则', '事件回放', '试演与反查', '流程编排', '双语校对', '独立验证', '来源核实', '差异'] as const;
type Tab = typeof tabs[number];

function useCloseGuard(session: string, dirty: boolean, busy: boolean, setError: (s: string) => void, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    if (session) void setGuard(session, dirty, busy).catch(() => setError('未能更新窗口关闭保护，请先保存工程'));
    if (session || !dirty && !busy) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [session, dirty, busy, enabled, setError]);
}

function EditOrder({ draft, workspace, close }: {
  draft: OrderDraft; workspace: Folder | null; close: () => void;
}) {
  const [, refresh] = useReducer(n => n + 1, 0);
  const busy = draft.busy;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [note, setNote] = useState<string>();
  const [choices, setChoices] = useState(new Map<string,string>());
  const [selected, select] = useState(draft.project.order.id);
  const [tab, switchTab] = useState<Tab>('订单与初态');
  const [word,openWord]=useState<WordIntent>();
  const [adding, begin] = useState<EntryPoint>();
  const [lastTrial, rememberTrial] = useState<number>();
  const [dialog, guard] = useState(false);
  const [inspected, setInspected] = useState(false);
  const [properties,editButton] = useState<'quick'|'full'>();
  const [liveDoors, showDoors] = useState(false);
  const [path, visitPath] = useState(false);
  const [matrix, visitMatrix] = useState(false);
  const [matrixInput, setMatrixInput] = useState(false);
  const [geometryInput, setGeometryInput] = useState(false);
  const [recovered, setRecovered] = useState(-1);
  const [external, setExternal] = useState<ReturnType<typeof compareOrders>>();
  const p = draft.project;
  const pending = matrixInput || geometryInput || choices.size > 0 || note !== undefined && note !== p.order.note;
  const dirty = draft.dirty || pending || dialog;
  const session = workspace?.id ?? '';
  const version = draft.version;
  const reviews = p.sources.records.filter(r => r.state === 'pending').length;

  function locate(id: string, device: boolean) {
    select(id);
    switchTab(device ? '设备与场景' : '来源核实');
  }

  function request(id:string) {
    select(id); switchTab('请求与反馈');
  }

  const apply: Edit = change => {
    try {
      const next = change();
      draft.edit(next);
      if (choices.size) {
        const keys = new Set(next.sources.pending.map(gapKey));
        setChoices(new Map([...choices].filter(([k]) => keys.has(k))));
      }
      setError(''); setMessage(''); refresh();
    } catch (e) { setError(String(e).slice(0, 360)); }
  };

  async function compareOriginal() {
    try {
      const file = (await entries(session, 'orders')).find(f => f.name === draft.original?.name);
      if (!file) throw Error('原件已移动');
      const doc = (await loadEntry(file, await readEntry(session, file))).decoded;
      if (doc.status === 'protected') throw Error(doc.issues.join(' · '));
      setExternal(compareOrders(doc.project, draft.project));
    } catch (e) { setError('原件不可比较，请另存。' + String(e).slice(0, 240)); }
  }

  async function save(mode: Destination | 'copy') {
    // The recovery timer may have fired before the previous render committed.
    if (draft.saving || (mode === 'recovery' && (draft.busy || !draft.dirty || draft.version !== version))) return;
    setError(''); setMessage('');
    try {
      const job = draft.save(writer(session), mode);
      refresh();
      const file = await job;
      if (mode === 'recovery') {
        setRecovered(version);
        setMessage('自动恢复副本已写入');
      } else {
        setMessage(!desktop ? '工程副本已生成，请核对下载文件' :
          mode === 'exchange' ? '交换副本已写入 exchange/' + file.name : '保存成功 · 已回读验证');
      }
    } catch (e) {
      setMessage('');
      const reason = e instanceof ProjectSizeError ? e.message : String(e).slice(0, 240);
      setError(mode === 'recovery' ? '自动恢复写入失败。' + reason :
        e instanceof ProjectSizeError ? reason : '写入失败，请重试或另存。' + reason);
    } finally { refresh(); }
  }

  useEffect(() => {
    if (!workspace || busy || error || !draft.dirty || recovered === version) return;
    const timer = window.setTimeout(() => void save('recovery'), 1800);
    return () => clearTimeout(timer);
  }, [workspace, version, recovered, busy, error]);
  useCloseGuard(session, dirty, busy, setError);

  function back() {
    if (draft.busy) return;
    if (dirty && !window.confirm('尚有未保存修改或未应用输入。确定离开当前工程？')) return;
    if (session) void setGuard(session, false, false).catch(() => setError('关闭保护状态未更新'));
    close();
  }
  function history(action: 'undo' | 'redo') {
    setError(''); setMessage(''); setNote(undefined);
    draft[action]();
    if (!draft.project.sources.records.some(r => r.owner === selected)) select(draft.project.order.id);
    refresh();
  }

  return <SheetGuard.Provider value={guard}><main className="working-order">
    <section className="project-bar">
      <div className="row">
        <button disabled={busy} onClick={back}>返回订单库</button>
        <h1>{orderNumber(p)}</h1><span>修订 {p.manifest.revision} · 保存 {p.manifest.workingSave}</span>
        <span className={'chip ' + (dirty ? 'warning' : '')}>{pending ? '有未应用输入' : draft.dirty ? '有未保存修改' :
          draft.original ? (desktop ? '已保存副本' : '已生成副本') : '原件受保护'}</span>
      </div>
      <div className="row">
        <button aria-label="撤销" title="撤销" disabled={!draft.canUndo || pending} onClick={() => history('undo')}><Icon name="undo" /></button>
        <button aria-label="重做" title="重做" disabled={!draft.canRedo || pending} onClick={() => history('redo')}><Icon name="redo" /></button>
        {desktop && <>
          <button onClick={() => void save('exchange')} disabled={draft.saving || pending}>写出交换副本</button>
          <button onClick={() => void save('copy')} disabled={draft.saving || pending}>另存为副本</button>
        </>}
        <button className="primary" disabled={draft.saving || pending} onClick={() => void save('orders')}><Icon name="save" />保存工程</button>
      </div>
    </section>
    {error && <div role="alert" className="error">{error}
      {draft.original && desktop && <button onClick={() => void compareOriginal()}>与磁盘原件比较</button>}</div>}
    <div className="work-tabs">
      <nav aria-label="工作台">
        {tabs.map(t => <button key={t} aria-pressed={tab === t} onClick={() => { if (t === '车辆与门') setInspected(true); if (t === '参数矩阵') visitMatrix(true); if (t === '事件回放') visitPath(true); switchTab(t); }}>{t}</button>)}
      </nav>
      <div className="row">
        <span className="current-object">选中 · <strong data-testid="selected-id" data-id={selected}>{objectName(p,selected)}</strong></span>
        <button className="chip" onClick={()=>openWord({target:selected})}>T1 就地编辑</button>
        {p.sources.pending.length > 0 && <button className="chip warning" title="可保存草稿，试演前请先重新关联"
          onClick={() => locate(p.sources.pending[0]!.owner,false)}>{p.sources.pending.length} 项未决引用</button>}
        <button className={reviews ? 'chip warning' : 'chip'} onClick={() => switchTab('来源核实')}>待核实 {reviews}</button>
      </div>
    </div>
    <div hidden={tab !== '订单与初态'}>
      <InitialPanel project={p} apply={apply} version={version} note={note ?? p.order.note} stage={setNote}
        locate={locate} addSensor={door => { begin({door, sensor:true}); switchTab('设备与场景'); }} />
    </div>
    {inspected && <div hidden={tab !== '车辆与门'}>
      <VehiclePanel quick={()=>editButton('quick')} add={door => { begin({ door }); switchTab('设备与场景'); }} p={p} apply={apply} selected={selected} select={select} pending={setGeometryInput}
        sources={() => switchTab('来源核实')} />
    </div>}
    {matrix && <div hidden={tab !== '参数矩阵'}>
      <DelayPanel p={p} reference={draft.reference} selected={selected} select={select} apply={apply} pending={setMatrixInput} />
    </div>}
    {matrixInput && tab !== '参数矩阵' && <p className="order-issue">参数矩阵有未应用的输入，返回矩阵核对或清空。</p>}
    {tab === '业务规则' && <LogicPanel p={p} selected={selected} select={select} apply={apply}
      replay={id=>{select(id);showDoors(false);visitPath(true);switchTab('事件回放');}}/>}
    {tab==='车门控制' && <DoorPanel p={p} selected={selected} select={select} apply={apply} locked={pending}
      live={()=>{showDoors(true);visitPath(true);switchTab('事件回放');}} request={request}
      sources={id=>locate(id,false)} add={door=>{begin({door,sensor:true});switchTab('设备与场景');}}/>}
    {path && <div hidden={tab !== '事件回放'}>
      <PathPanel active={tab==='事件回放'} doors={liveDoors} showDoors={showDoors}
        configure={id=>{select(id);switchTab('车门控制');}} p={p} version={version} reference={draft.reference} selected={selected} select={select}
        apply={apply} pending={pending} sources={()=>switchTab('来源核实')}
        matrix={id=>{select(id);visitMatrix(true);switchTab('参数矩阵');}}/>
    </div>}
    {tab === '请求与反馈' && <RequestPanel p={p} selected={selected} select={select} apply={apply}
      trace={id=>{select(id);switchTab('试演与反查');}} locate={id=>locate(id,true)}/>}
    {tab === '流程编排' && <FlowPanel wording={(target,preview=false)=>openWord({target,preview})} p={p} apply={apply} selected={selected} select={select} version={version}
      pending={pending} sources={id=>locate(id,false)} />}
    {tab==='独立验证' && <ValidationPanel {...{p,version,selected,select,pending}}
      apply={change=>{if(draft.project===p) apply(change);}} jump={(id,where)=>{
      select(id);
      if(where==='text') {openWord({target:id});return;}
      if(where==='source') switchTab('来源核实');
      else if(where==='step') switchTab('流程编排');
      else if(p.rules.logic.some(r=>r.id===id)) switchTab('业务规则');
      else if(p.vehicle.doors.some(d=>d.id===id)||id==='vehicle'||where==='rule'&&p.rules.retention.some(t=>t.id===id))
        switchTab('车门控制');
      else if(where==='rule'&&p.devices.channels.some(c=>c.id===id)) switchTab('请求与反馈');
      else switchTab('设备与场景');
    }}/>}
    {(word || tab==='双语校对') && <WordPanel p={p} intent={word} pending={pending} open={openWord} apply={apply}
      version={version} table={tab==='双语校对'} jump={r=>{
        select(r.owner);
        switchTab(r.flow?'流程编排':r.owner===p.order.id?'订单与初态':r.area==='请求'?'请求与反馈':'设备与场景');
      }}/>}
    {tab === '试演与反查' && <TrialPanel request={request} p={p} version={version} selected={selected} select={select} pending={pending}
      previous={lastTrial} remember={rememberTrial} locate={locate} />}
    {tab === '设备与场景' && <DevicePanel wording={target=>openWord({target})} editButton={()=>editButton('full')} trace={() => switchTab('试演与反查')} p={p} apply={apply} selected={selected} select={select} at={adding}
      add={begin} locked={geometryInput} sources={() => switchTab('来源核实')} locate={id => {
        select(id); setInspected(true); switchTab('车辆与门');
      }} />}
    {!!choices.size && tab !== '来源核实' && <p className="order-issue">来源核实中有未应用的替换，请先确认或清空选择。</p>}
    {tab === '来源核实' && <SourcePanel p={p} apply={apply} selected={selected} select={select} choices={choices}
      choose={(key, value) => setChoices(old => {
        const next = new Map(old);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      })} />}
    {tab === '差异' && <div className="panel pane-body">
      <h2>与上次保存或打开的工程比较</h2>
      {!!p.studio.recheck?.length && <RecheckList p={p} />}
      <Differences entries={changes(draft.baseline, p)} />
      {p.studio.reference && <details>
        <summary>参考对象映射 · {p.studio.mapping?.length}</summary>
        <p>{p.studio.reference.project} · 修订 {p.studio.reference.revision}</p>
        {p.studio.mapping?.map(row => <p key={row.from}>{row.from} → {row.to}</p>)}
      </details>}
    </div>}
    <div className="order-message" role="status">{draft.saving ? '正在校验写入…' : busy ? '正在写入自动恢复副本…' : message}</div>
    {properties && <ButtonSheet request={request} p={p} reference={draft.reference} id={selected} apply={apply} select={select}
      locate={()=>{setInspected(true); switchTab('车辆与门');}} quick={properties==='quick'} close={()=>editButton(undefined)} />}
    {external && <Sheet title="比较" onClose={() => setExternal(undefined)}>
      <h2>{relations[external.relation]} · 磁盘原件 → 当前草稿</h2>
      <Differences entries={external.differences} />
    </Sheet>}
  </main></SheetGuard.Provider>;
}

export function OrderApp() {
  const [current, setCurrent] = useState<Folder | null>(null);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [dialog, guard] = useState(false);
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState('');
  const notices = useRef<HTMLDialogElement>(null);
  const [imports] = useState<Imports>(() => new Map());
  useCloseGuard(current?.id ?? '', dialog, false, setError, !draft);
  function select(value: Folder) { imports.clear(); setCurrent(value); setSettings(false); setError(''); }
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
        <span className="edition">M6</span>
      </div>
    </header>
    <dialog ref={notices} className="notices panel" aria-label="资源许可">
      <div className="section-title"><h2>资源许可</h2><button onClick={() => notices.current?.close()}>关闭</button></div>
      <pre>{__CV_NOTICES__}</pre>
    </dialog>
    {error && <div className="error" role="alert">{error}</div>}
    {settings ? <WorkspaceSettings current={current} changed={select} close={() => setSettings(false)} /> :
      draft ? <EditOrder draft={draft} workspace={current} close={() => setDraft(null)} /> :
      <SheetGuard.Provider value={guard}><OrderLibrary imports={imports} current={current} edit={setDraft} /></SheetGuard.Provider>}
  </div>;
}
