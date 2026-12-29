import { useState } from 'react';
import { byId, supportedScenes, type CustomerButton } from '@cv/core';
import {
  addDevice, availablePoint, deviceRecord, impactOf, reuseDevice, type AddDevice, type Placement, type StudioProject,
} from '@cv/project';
import { areas, gate, section } from './geometry';
import { objectName } from './labels';
import { ImpactList, type Proposal } from './ImpactSheet';
import { Sheet } from './OrderControls';

type Option = { id: string; name: string; en: string; service: CustomerButton['service']; symbol: CustomerButton['symbol'] };
const keys: Option[] = [
  { id: 'stop', name: '普通下车', en: 'Stop', service: 'alight', symbol: 'stop' },
  { id: 'chair', name: '轮椅下车', en: 'Wheelchair stop', service: 'alight', symbol: 'chair' },
  { id: 'combo-alight', name: '轮椅下车（组合图案）', en: 'Wheelchair stop (combination)', service: 'alight', symbol: 'combo' },
  { id: 'pram', name: '婴儿车下车', en: 'Stroller stop', service: 'alight', symbol: 'stroller' },
  { id: 'priority', name: '优先区下车', en: 'Priority stop', service: 'alight', symbol: 'cane' },
  { id: 'combo', name: '轮椅与婴儿车组合上车', en: 'Boarding help', service: 'board', symbol: 'combo' },
  { id: 'chair-boarding', name: '轮椅上车', en: 'Wheelchair boarding', service: 'board', symbol: 'chair' },
  { id: 'pram-boarding', name: '婴儿车上车', en: 'Stroller boarding', service: 'board', symbol: 'stroller' },
  { id: 'opening', name: '自助开门', en: 'Passenger door', service: 'door', symbol: 'stop' },
];
const controls = { enable: '开门使能开关', hold: '婴儿车保持开关', sensor: '防夹传感器',
  bell: '下车仪表通道', wheelchair: '轮椅仪表通道', stroller: '婴儿车仪表通道', cane: '优先区仪表通道',
  driver: '司机 STOP', buzzer: '蜂鸣器' };
const icons = { bell: 'bell', wheelchair: 'chair', stroller: 'stroller', cane: 'cane', driver: 'driver' } as const;
export type EntryPoint = { door?: string; side?: 'inside' | 'outside'; sensor?: boolean };

export function DoorChecks({ p, values, set }: { p: StudioProject; values: string[]; set: (next: string[]) => void }) {
  return <div className="door-checks">
    <h3>控制范围</h3>
    <div className="row">{p.vehicle.doors.map((d, i) => <label className="check-line" key={d.id}>
      <input type="checkbox" aria-label={'控制 ' + gate(i)} checked={values.includes(d.id)}
        onChange={e => set(e.target.checked ? [...values, d.id] : values.filter(id => id !== d.id))} />
      {gate(i)} · {section(d.section)}
    </label>)}</div>
  </div>;
}

type Props = { p: StudioProject; at: EntryPoint; close: () => void; select: (id: string) => void; offer: (change: Proposal) => void };
export function AddDeviceSheet({ p, at, close, select, offer }: Props) {
  const [key, choose] = useState(at.sensor ? 'sensor' : at.side === 'outside' ? 'combo' : 'stop');
  const [anchor, go] = useState(at.door ?? p.vehicle.doors[0]!.id);
  const [scope, setScope] = useState(at.door ? [at.door] : []);
  const [raw, place] = useState<Placement['mount']>(at.side === 'outside' ? 'body' : 'pole');
  const [zh, setZh] = useState('');
  const [en, setEn] = useState('');
  const [count, setCount] = useState('1');
  const [error, setError] = useState('');
  const option = keys.find(k => k.id === key);
  const toggle = key === 'hold' || key === 'enable';
  const name = option?.name ?? controls[key as keyof typeof controls];
  function locations(key: Option, door: string) {
    return (Object.keys(areas) as Placement['mount'][]).filter(mount => {
      const inside = mount === 'pole' || mount === 'wall';
      if (inside ? key.service === 'board' || at.side === 'outside' : key.service === 'alight' || at.side === 'inside') return false;
      return supportedScenes(p.vehicle.doors, { ...key, door, mount }).length > 0;
    });
  }
  function chooseFunction(id: string) {
    const target = keys.find(k => k.id === id);
    if (target && !locations(target, anchor).length) {
      const first = p.vehicle.doors.find(d => locations(target, d.id).length);
      if (!first || at.door) return;
      go(first.id);
    }
    choose(id); setError(''); setZh(''); setEn('');
  }
  const mounts = option ? locations(option, anchor) : [];
  const mount = mounts.includes(raw) ? raw : mounts[0]!;
  const door = byId(p.vehicle.doors, anchor);
  const same = p.devices.buttons.filter(b => {
    if (!option || b.service !== option.service) return false;
    // A combined symbol supports both boarding scenes, but only S02 indoors.
    const combined = b.symbol === 'combo' && (option.symbol === 'chair' ||
      option.service === 'board' && option.symbol === 'stroller');
    if (b.symbol !== option.symbol && !combined) return false;
    const m = p.vehicle.mounts.find(m => m.id === b.mountId);
    if (!m || p.sources.pending.some(g => g.owner === m.id) || deviceRecord(p,b.id)?.status !== 'present') return false;
    const d = p.vehicle.doors.find(d => d.id === m.door);
    return d?.section === door.section && (option.service !== 'door' || m.door === anchor &&
      ['leaf','body'].includes(m.mount) === ['leaf','body'].includes(mount));
  });
  const existing = key === 'driver' ? p.devices.channels.find(c => c.icon === 'driver') :
    key === 'sensor' ? p.devices.sensors.find(s => s.door === anchor) :
      key === 'buzzer' && deviceRecord(p,p.devices.buzzer.id)?.status === 'present' ? p.devices.buzzer : undefined;
  const named = option ? p.devices.buttons : toggle ? p.devices.switches : [];
  const english = option?.en ?? (key === 'hold' ? 'Stroller hold' : 'Door enable');
  const usedZh = new Set(named.map(d => d.name.zh));
  const usedEn = new Set(named.map(d => d.name.en));
  let seq = p.devices.buttons.length + p.devices.switches.length + 1;
  while (usedZh.has(name + ' ' + seq) || usedEn.has(english + ' ' + seq)) seq++;
  const label = { zh: zh.trim() || name + ' ' + seq, en: en.trim() || english + ' ' + seq };
  const conflicts = existing ? [existing] : named.filter(d => d.name.zh === label.zh || d.name.en === label.en);
  const quantity = count ? Number(count) : null;
  const valid = quantity === null || Number.isSafeInteger(quantity) && quantity > 0;
  function newDevice(): AddDevice {
    if (option) {
      const placement = availablePoint(p, anchor, mount);
      if (!placement) throw Error('此安装区没有空闲预设位置，请选择其他安装区或调整已有设备');
      return { role: 'button', placement, name: label, quantity, service: option.service, symbol: option.symbol };
    }
    if (toggle) return { role: 'switch', name: label, kind: key === 'hold' ? 'stroller' : 'enable', doors: scope };
    if (key === 'sensor') return { role: 'obstruction', door: anchor };
    if (key === 'buzzer') return { role: 'buzzer' };
    return { role: 'indicator', icon: icons[key as keyof typeof icons] };
  }
  function submit(reuse?: string) {
    try {
      const result = reuse ? { id: reuse, project: reuseDevice(p, reuse, quantity ?? 0) } : addDevice(p, newDevice());
      const old = reuse && deviceRecord(p,reuse);
      const title = old ? old.label + ' · 实装 ' + old.quantity + ' → ' + deviceRecord(result.project,result.id)!.quantity :
        '新增' + name + (option ? ' · ' + areas[mount] : '');
      const affected = reuse ? [reuse] : toggle ? scope : key === 'sensor' || option ? [anchor] : [];
      offer({ title, next: result.project, rows: impactOf(p,affected), finish: () => select(result.id) });
    } catch (e) { setError(String(e).slice(0,240)); }
  }
  const nearby = at.door;
  return <Sheet title={nearby ? '从门区添加设备' : '添加设备'} onClose={close}>
    <div className="device-fields">
      <label>设备功能<select aria-label="设备功能" value={key} onChange={e => chooseFunction(e.target.value)}>
        <optgroup label="乘客按钮">{keys.filter(k => at.side === 'inside' ? k.service !== 'board' :
          at.side === 'outside' ? k.service !== 'alight' : true)
          .map(k => <option value={k.id} key={k.id} disabled={!!nearby && !locations(k, anchor).length}>{k.name}</option>)}</optgroup>
        <optgroup label="控制与提示">{Object.entries(controls).filter(([v]) =>
          !nearby || ['enable','hold','sensor'].includes(v)).map(([v,t]) => <option key={v} value={v}>{t}</option>)}</optgroup>
      </select></label>
      {(option || key === 'sensor') && <label>安装门区<select aria-label="安装门区" value={anchor}
        onChange={e => { go(e.target.value); setError(''); }}>
        {p.vehicle.doors.map((d,i) => <option key={d.id} value={d.id} disabled={!!option && !locations(option, d.id).length}>{gate(i)} · {section(d.section)}</option>)}
      </select></label>}
      {option && <>
        <label>挂点预设<select aria-label="挂点预设" value={mount} onChange={e => place(e.target.value as Placement['mount'])}>
          {mounts.map(m => <option key={m} value={m}>{areas[m]}</option>)}
        </select></label>
        <label>实装或追加数量<input aria-label="新增实装数量" type="number" min="1" value={count} placeholder="未知请留空"
          onChange={e => setCount(e.target.value)} /></label>
      </>}
      {(option || toggle) && <>
        <label>设备中文名<input aria-label="设备中文名" maxLength={128} value={zh} placeholder={label.zh} onChange={e => setZh(e.target.value)} /></label>
        <label>设备英文名<input aria-label="设备英文名" maxLength={128} value={en} placeholder={label.en} onChange={e => setEn(e.target.value)} /></label>
      </>}
    </div>
    {toggle && <DoorChecks p={p} values={scope} set={setScope} />}
    {option && <p className="muted">新增会建立独立输入和本门请求，默认不绑定仪表或声音。在“场景”选择展示的代表按钮。</p>}
    {!!same.length && <div className="reference-intro">
      <h2>可复用设备</h2><p>同一实物可在“场景”中指定为代表，无需追加数量。新增同类实物时可复用原配置。</p>
      {same.map(b => <div key={b.id} className="row">
        {b.symbol === 'combo' && <button onClick={() => { select(b.id); close(); }}>查看组合键 {b.name.zh}</button>}
        {b.symbol === option?.symbol &&
          <button onClick={() => submit(b.id)} disabled={!valid || !quantity || b.quantity === null}>复用 {b.name.zh}</button>}
        <small>已有 {b.quantity ?? '未知'} 件</small>
      </div>)}
    </div>}
    {conflicts.map(device => {
      const rows = impactOf(p, [device.id]);
      return <div className="order-issue" key={device.id} data-device-id={device.id}>
        <p>{key === 'driver' ? '司机 STOP 通道唯一' : existing ? name + '已存在' : '中英文名称与已有设备重复'} · {objectName(p,device.id)}</p>
        <details>
          <summary>现有对象的 {rows.length} 项关联将保留</summary>
          <ImpactList p={p} rows={rows} />
        </details>
        <button onClick={() => { select(device.id); close(); }}>查看已有设备</button>
      </div>;
    })}
    {error && <div role="alert" className="order-issue">{error}</div>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={conflicts.length > 0 || !!option && !valid || toggle && !scope.length}
        onClick={() => submit()}>核对新增</button></div>
  </Sheet>;
}
