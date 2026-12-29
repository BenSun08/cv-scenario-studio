import { useState } from 'react';
import { Simulation, type Initial } from '@cv/core';
import { initialChange, installation, modelName, previewOrder, type StudioProject } from '@cv/project';
import { Icon } from '../Icons';
import { BusProfile } from './OrderControls';
import { editNote } from './draft';

export type Edit = (change: () => StudioProject) => void;
type Props = {
  project: StudioProject; apply: Edit; version: number; note: string; stage: (value: string) => void;
};

function Trial({ project, version }: Pick<Props,'project' | 'version'>) {
  const [run, setRun] = useState<{ sim: Simulation; version: number }>();
  const [error, setError] = useState('');
  function start() {
    try {
      setRun({ sim: new Simulation(previewOrder(project)), version });
      setError('');
    } catch (e) { setError('暂不能试演，请检查依赖与核实状态。' + String(e).slice(0, 210)); }
  }
  return <section className="panel trial-card">
    <div className="section-title"><h2><Icon name="play" />内核试演</h2>
      <button onClick={start}>试演初态</button></div>
    <div className="pane-body">
      {error && <p className="order-issue" role="alert">{error}</p>}
      {!run && <p className="muted">按已应用的订单初态启动。试演中的变化不会写回工程。</p>}
      {run && (run.version !== version ? <span className="chip warning">试演已过期，按新初态重新试演</span> :
        <><strong>试演中 · 订单初态</strong>
          <span>{run.sim.power ? '试演电源开' : '试演电源关'}</span>
          <p>已开开关 · {run.sim.switches.join('、') || '无'}</p>
          <p>已开门 · {project.vehicle.doors.flatMap((d, i) => run.sim.position(d.id) ? [i + 1] : []).join('、') || '无'}</p>
          <button onClick={() => {
            run.sim.advance(run.sim.now, [{ kind: 'power', on: !run.sim.power }]);
            setRun({ ...run });
          }}>切换试演电源</button></>)}
    </div>
  </section>;
}

export function InitialPanel({ project: p, apply, note, stage, version }: Props) {
  const initial = p.order.initial;
  const toggle = (field: Exclude<keyof Initial, 'power'>, key: string, value: boolean) => {
    const list = value ? [...initial[field], key] : initial[field].filter(id => id !== key);
    apply(() => initialChange(p, { ...initial, [field]: list }));
  };
  const control = (label: string, checked: boolean, select: (value: boolean) => void, disabled = false) =>
    <label className="check-line" key={label}>
      <input type="checkbox" aria-label={'初态 · ' + label} checked={checked} disabled={disabled} onChange={e => select(e.target.checked)} />
      {label}<small>{disabled ? '未装或待核实' : checked ? '开' : '关'}</small>
    </label>;
  return <div className="order-overview">
    <div className="column">
      <section className="panel">
        <div className="section-title"><h2><Icon name="bus" />{modelName(p)}</h2>
          <small>{p.order.language === 'en' ? 'English' : '简体中文'} · {p.vehicle.doors.length} 门 · {p.devices.buttons.length} 按钮</small></div>
        <div className="bus-summary"><BusProfile body={p.vehicle.body} /></div>
      </section>
      <section className="panel">
        <div className="section-title"><h2><Icon name="signal" />订单初态</h2><small>修改后按保存工程写入</small></div>
        <div className="initial-grid">
          <div>
            <h3>电源与控制</h3>
            {control('电源', initial.power, power => apply(() => initialChange(p, { ...initial, power })))}
            {p.devices.switches.map(s => control(s.name.zh, initial.on.includes(s.id), value => toggle('on', s.id, value),
              !['off', 'on'].includes(installation(p, s.id))))}
          </div>
          <div><h3>门状态</h3>{p.vehicle.doors.map((d, i) => control((i + 1) + ' 号门打开',
            initial.open.includes(d.id), value => toggle('open', d.id, value)))}</div>
          <div><h3>防夹输入</h3>{p.vehicle.doors.map((d, i) => {
            const s = p.devices.sensors.find(s => s.door === d.id);
            return s && control((i + 1) + ' 号门防夹', initial.obstructed.includes(d.id),
              value => toggle('obstructed', d.id, value), installation(p, s.id) !== 'present');
          })}</div>
        </div>
      </section>
    </div>
    <div className="column">
      <section className="panel">
        <div className="section-title"><h2><Icon name="file" />工程信息</h2><small>仅工程侧</small></div>
        <div className="pane-body">
          <div>{p.scenarios.flows.length} 条流程 · {p.verification.cases.length} 个独立用例</div>
          {p.studio.reference && <small>参考修订 {p.studio.reference.revision} · {p.studio.mapping?.length ?? 0} 个对象映射</small>}
          <label>工程备注<textarea rows={3} maxLength={1024} value={note} onChange={e => stage(e.target.value)} /></label>
          <div className="row">
            <button onClick={() => stage(p.order.note)} disabled={note === p.order.note}>恢复原文</button>
            <button disabled={!note.trim() || note === p.order.note} onClick={() => {
              apply(() => editNote(p, note)); stage(note.trim());
            }}>应用备注</button>
          </div>
        </div>
      </section>
      <Trial project={p} version={version} />
    </div>
  </div>;
}
