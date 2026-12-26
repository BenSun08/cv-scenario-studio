import { byId, type Order } from '@cv/core';
import { Icon } from './Icons';
import { kindName } from './LayoutLab';

export function DoorSettings({ order, selected, raw, change, disabled }: {
  order: Order; selected: string; raw: string; change: (s: string) => void; disabled: boolean;
}) {
  const door = byId(order.doors, selected);
  const name = order.doors.indexOf(door) + 1 + ' 号门';
  const editable = door.id === 'D2';
  const value = Number(raw);
  const label = (t: number | null) => t ? t / 1000 + ' 秒' : '手动';
  const invalid = !validDelay(raw);
  return <section className="panel settings">
    <div className="section-title">
      <h2><Icon name="door" /> {name}设置</h2>
      <small>{door.id}</small>
    </div>
    <div className="inset">
      <dl>
        <div><dt>门型</dt><dd>{kindName[door.kind]}</dd></div>
        <div><dt>防夹传感器</dt><dd>{door.sensor ? '已配置' : '未配置'}</dd></div>
      </dl>
      {editable ? <>
        <label htmlFor="delay" className="field-name">车外关门延时</label>
        <div className="spinner" role="group" aria-label={invalid ? '延时无效' : '车外延时 ' + value + ' 秒'}>
          <button aria-label="减少一秒" disabled={disabled || invalid || value <= 1} onClick={() => change(String(Math.max(1, value - 1)))}>−</button>
          <input type="number" id="delay" min="1" max="60" step="1" value={raw} disabled={disabled} aria-invalid={invalid}
            onChange={e => change(e.target.value)} />
          <span>秒</span>
          <button aria-label="增加一秒" disabled={disabled || invalid || value >= 60} onClick={() => change(String(Math.min(60, value + 1)))}>+</button>
        </div>
        {invalid && <p role="alert">请输入 1 到 60 之间的整秒数。</p>}
        <div className="keep">
          <strong>{'车内延时 ' + label(door.insideMs)}</strong>
          <small>车内与车外独立计时</small>
        </div>
      </> : <>
        <div className="keep">车外延时 {label(door.outsideMs)} · 车内 {label(door.insideMs)}</div>
        <p>此门只读。选择 2 号门可调整车外延时。</p>
      </>}
    </div>
  </section>;
}

export function validDelay(raw: string) {
  const value = Number(raw);
  return Number.isInteger(value) && value >= 1 && value <= 60;
}
