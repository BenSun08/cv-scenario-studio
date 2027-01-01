import { useMemo, useState } from 'react';
import {
  canEditButton, controlScope, deviceCatalog, publicFace, deviceRoles, impactOf, rebaseSaved, removeDevice, setControlScope,
  type DeviceRole, type Identifier, type StudioProject,
} from '@cv/project';
import { DeviceFace } from '@cv/visuals';
import { removeSensorPlan } from './DoorSheet';
import { TemplateSheet } from './TemplateSheet';
import { ProfileSheet } from './ProfileSheet';
import { AddDeviceSheet, DoorChecks, type EntryPoint } from './AddDeviceSheet';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import { Sheet } from './OrderControls';
import { gate, section } from './geometry';
import { Installation } from './SourcePanel';
import { ScenePanel } from './ScenePanel';
import { deviceName, objectName } from './labels';
import type { Edit } from './InitialPanel';
import './devices.css';

const modes = ['设备清单', '门区', '场景'] as const;
type Props = {
  wording:(id:string)=>void;
  p: StudioProject; apply: Edit; selected: string; select: (id: string) => void; locate: (id: string) => void;
  editButton:()=>void; at?: EntryPoint | undefined; add: (point?: EntryPoint) => void; trace: () => void; locked: boolean; sources: () => void;
};
type Offer = (proposal: Proposal) => void;

function Scope({ p, id, close, offer }: { p: StudioProject; id: string; close: () => void; offer: Offer }) {
  const current = controlScope(p, id);
  const [values, set] = useState(current);
  const [error, setError] = useState('');
  function propose() {
    try {
      const next = setControlScope(p,id,values);
      offer({ next, title: '变更作用门组 · ' + objectName(p,id), rows: impactOf(p, [id, ...current, ...values]) });
      close();
    } catch (e) { setError(String(e).slice(0,160)); }
  }
  return <Sheet title="设置作用门组" onClose={close}>
    <DoorChecks p={p} values={values} set={set} />
    <p className="muted">使能范围包含车内外自助按钮。婴儿车开关按所选门保持。保留其他开关和原有定时。</p>
    {error && <p className="order-issue" role="alert">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={!values.length || values.length === current.length && values.every(v => current.includes(v))}
        onClick={propose}>核对范围</button></div>
  </Sheet>;
}

function DeviceDetail({ p, row, apply, locate, sources, trace, offer, locked, editButton }: Pick<Props, 'p'|'apply'|'locate'|'sources'|'trace'|'locked'|'editButton'> & {
  row: Identifier; offer: Offer;
}) {
  const [scope, setScope] = useState(false);
  const [template, openTemplate] = useState(false);
  const [profile, openProfile] = useState(false);
  const [error, setError] = useState('');
  const id = row.id;
  const links = useMemo(() => impactOf(p,[id]), [p,id]);
  const fixed = row.role === 'door' || row.role === 'power';
  const button = p.devices.buttons.find(b => b.id === id);
  const details = p.studio.profiles?.find(r => r.owner === id);
  const face = publicFace(details?.face ?? null,p.assets.icons);
  function remove() {
    try {
      const sensor=p.devices.sensors.find(s=>s.id===id);
      if (sensor && p.rules.policies.some(r=>r.door===sensor.door && r.sensorId===id)) {
        offer(removeSensorPlan(p,sensor.door));
        return;
      }
      const next = removeDevice(p,id);
      offer({ title: '移除设备 · ' + row.label, next, rows: links });
    } catch (e) { setError(String(e).slice(0,240)); }
  }
  return <section className="panel device-detail">
    <div className="section-title"><h2>{deviceRoles[row.role]}</h2><button onClick={sources}>查看来源</button></div>
    <div className="pane-body">
      {button && face && <div className="physical-preview">
        <DeviceFace face={face} symbol={button.symbol} />
        <small>{button.name.zh}</small>
      </div>}
      {fixed ? <strong>{row.label}</strong> : <Installation p={p} selected={id} apply={apply} />}
      <dl>
        {details?.template && <><dt>模板来源</dt><dd>{details.template.code} · {details.template.version}</dd></>}
        <dt>功能</dt><dd>{row.function}</dd>
        {!!row.doors.length && <><dt>关联门</dt><dd>{row.doors.map(key => {
          const i = p.vehicle.doors.findIndex(d => d.id === key);
          return i < 0 ? '门区待关联' : gate(i);
        }).join('、')}</dd></>}
      </dl>
      <div className="row">
        {(row.role === 'button' || row.role === 'door' || row.role === 'obstruction') &&
          <button className="primary" onClick={() => locate(row.role === 'obstruction' ? row.doors[0]! : id)}>车身定位</button>}
        {['driver','indicator','buzzer'].includes(row.role) && <button className="primary" onClick={trace}>反查反馈</button>}
        {row.role === 'switch' && <button onClick={() => setScope(true)}>设置作用门组</button>}
        {button && <button disabled={!canEditButton(p,id)} onClick={editButton}>按钮属性</button>}
        {!fixed && <button onClick={() => openProfile(true)}>外观与工程属性</button>}
        {!fixed && <button onClick={() => openTemplate(true)}>单设备模板</button>}
        {!fixed && <button className="remove" disabled={locked} onClick={remove}>移除设备</button>}
      </div>
      {error && <div className="order-issue" role="alert">{error}</div>}
      {locked && <p className="muted">请先处理未应用的位置或尺寸，再移除设备。</p>}
      <details><summary>反向引用 · {links.length} 项</summary>
        {links.map(link => <p key={link.id}><strong>{link.label}</strong><br /><small>{link.path}</small></p>)}
      </details>
    </div>
    {template && <TemplateSheet p={p} id={id} close={() => openTemplate(false)} offer={offer} />}
    {profile && <ProfileSheet p={p} id={id} close={() => openProfile(false)} offer={offer} />}
    {scope && <Scope p={p} id={id} close={() => setScope(false)} offer={offer} />}
  </section>;
}

function installedButtons(rows: Identifier[], side: 'inside' | 'outside') {
  let count = 0n, unknown = 0, pending = 0;
  for (const r of rows) {
    if (r.side !== side || r.status === 'absent') continue;
    if (r.status === 'unknown') pending++;
    else if (r.quantity === null) unknown++;
    else count += BigInt(r.quantity);
  }
  const notes = [unknown && unknown + ' 项数量未知', pending && pending + ' 项实装待核实'].filter(Boolean);
  if (!notes.length) return count + ' 件';
  return (count ? count + ' 件，另 ' : '') + notes.join('，');
}

export function DevicePanel({ p, wording, selected, select, apply, locate, at, add, locked, sources, trace, editButton }: Props) {
  const [mode, setMode] = useState<typeof modes[number]>(p.scenarios.scenes.some(s=>s.id===selected)?'场景':'设备清单');
  const [role, filterRole] = useState<DeviceRole | ''>('');
  const [query, search] = useState('');
  const [area, filterArea] = useState('');
  const [side, filterSide] = useState<EntryPoint['side']>();
  const [proposal, offer] = useState<Proposal>();
  const all = useMemo(() => deviceCatalog(p).map(d => ({ ...d, label:deviceName(p,d) })), [p]);
  const zones = mode === '门区';
  const doors = p.vehicle.doors;
  const keys = doors.filter(d => !area || d.id === area || d.section === area).map(d => d.id);
  const shown = all.filter(d => (!role || d.role === role) && (!zones ||
    d.doors.some(id => keys.includes(id)) && (!side || d.side === side)) &&
    [d.id, d.label, d.function, deviceRoles[d.role], ...d.doors].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const row = all.find(d => d.id === selected);
  function showDevice(id: string) {
    search(''); filterRole(''); filterArea(''); filterSide(undefined);
    setMode('设备清单'); select(id);
  }
  function accept() {
    if (!proposal) return;
    const next = proposal.next;
    apply(() => next.manifest.snapshot === p.manifest.snapshot ? next : rebaseSaved(next, p));
    if (proposal.finish) proposal.finish();
    else if (row && !deviceCatalog(next).some(d => d.id === selected)) select('vehicle');
    offer(undefined);
  }
  function start() {
    const point: EntryPoint = {};
    if (zones && area && keys[0]) point.door = keys[0];
    if (zones && side) point.side = side;
    add(point);
  }
  return <>
    <div className="device-nav">
      <div className="row">{modes.map(m => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{m}</button>)}</div>
      <button className="primary" onClick={start} aria-label="添加设备">＋ 添加设备</button>
    </div>
    {mode === '场景' ? <ScenePanel p={p} wording={wording} selected={selected} offer={offer} locate={locate} /> : <div className="device-layout">
      <section className="panel">
        <div className="device-filters">
          <input type="search" className="grow" value={query} aria-label="检索设备" placeholder="名称、功能、门或通道身份"
            onChange={e => search(e.target.value)} />
          <select aria-label="设备类别" value={role} onChange={e => filterRole(e.target.value as typeof role)}>
            <option value="">所有类别</option>
            {Object.entries(deviceRoles).map(([key,t]) => <option key={key} value={key}>{t}</option>)}
          </select>
          {zones && <>
            <select aria-label="筛选门区" value={area} onChange={e => filterArea(e.target.value)}>
              <option value="">全部门区</option>
              {p.vehicle.body.sections.map(s => <option key={s.id} value={s.id}>{section(s.id)}</option>)}
              {doors.map((d,i) => <option key={d.id} value={d.id}>{gate(i)}</option>)}
            </select>
            <select aria-label="筛选内外" value={side ?? ''} onChange={e => filterSide(e.target.value as typeof side || undefined)}>
              <option value="">全部位置</option><option value="inside">车内</option><option value="outside">车外</option>
            </select>
          </>}
        </div>
        {zones && <div className="door-summary">{doors.map((d,i) => {
          if (!keys.includes(d.id)) return null;
          const linked = all.filter(r => r.doors.includes(d.id));
          const sensor = linked.find(r => r.role === 'obstruction');
          return <button key={d.id} onClick={() => filterArea(d.id)}>
            <strong>{gate(i)} · {section(d.section)}</strong>
            <small>车内 {installedButtons(linked, 'inside')}　车外 {installedButtons(linked, 'outside')}</small>
            <small>{sensor?.status === 'present' ? '有防夹' : sensor?.status === 'unknown' ? '防夹待核实' : '未配防夹'}</small>
          </button>;
        })}</div>}
        <div className="device-row device-header"><span>设备 · {shown.length}</span><span>功能</span><span>门区</span><span>实装</span></div>
        <div className="device-list">
          {!shown.length && <p className="pane-body">当前筛选范围没有设备。</p>}
          {shown.map(d => <button key={d.id} className="device-row" data-device-id={d.id} aria-label={'设备 ' + d.label}
            aria-pressed={selected === d.id} onClick={() => select(d.id)}>
            <span>{d.label}<small>{deviceRoles[d.role]}</small></span>
            <span>{d.function}</span>
            <span>{d.doors.map(key => doors.findIndex(x => x.id === key) + 1 || '失效').join('、') || '驾驶区'}</span>
            <span>{d.status === 'absent' ? '未装' : d.status === 'unknown' ? '待核实' : d.quantity ?? '未知'}</span>
          </button>)}
        </div>
      </section>
      {row ? <DeviceDetail editButton={editButton} key={row.id} p={p} row={row} apply={apply} locate={locate} sources={sources} trace={trace} offer={offer} locked={locked} /> :
        <aside className="panel pane-body"><h2>选择设备</h2><p className="muted">查看实装与反向引用，或在车身上选择挂点。</p></aside>}
    </div>}
    {at && !proposal && <AddDeviceSheet p={p} at={at} close={() => add()} select={showDevice} offer={v => { add(); offer(v); }} />}
    {proposal && <ImpactSheet p={p} proposal={proposal} accept={accept} close={() => offer(undefined)} />}
  </>;
}
