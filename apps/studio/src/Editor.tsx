import { useMemo, useState } from 'react';
import { byId } from '@cv/core';
import { Vehicle } from '@cv/visuals';
import { withDelay, type Project } from '@cv/project';
import { useSimulation } from './simulation';
import { Icon } from './Icons';
import { Delivery } from './Delivery';
import { Timeline } from './Timeline';
import { LayoutLab, kindName } from './LayoutLab';
import { DoorSettings, validDelay } from './DoorSettings';
import { desktop } from './native';

type Props = {
  initial: Project; busy: boolean; save: (p: Project) => Promise<boolean>;
  open: () => void; close: () => void;
};

export function Editor({ initial, busy, save, open, close }: Props) {
  const [saved, setSaved] = useState(initial);
  const baseline = byId(saved.order.doors, 'D2').outsideMs! / 1000;
  const [raw, setRaw] = useState(String(baseline));
  const [past, setPast] = useState<string[]>([]);
  const [future, setFuture] = useState<string[]>([]);
  const [selected, setSelected] = useState('D2');
  const [marker, setMarker] = useState('outside');
  const [lab, setLab] = useState(false);
  const [preview, setPreview] = useState(false);
  const valid = validDelay(raw);
  const changed = !valid || Number(raw) !== baseline;
  const project = useMemo(() => valid ? withDelay(saved, Number(raw) * 1000) : saved, [saved, raw, valid]);
  const { order } = project;
  const sim = useSimulation(order);
  const result = sim.result;
  const target = byId(order.doors, 'D2');
  const controls = order.buttons.filter(b => order.rules.some(r => r.buttonId === b.id && r.action !== 'request' && r.targetId === 'D2'));

  function change(next: string, action: 'edit' | 'undo' | 'redo' = 'edit') {
    setPast(action === 'undo' ? past.slice(0, -1) : [...past.slice(-49), raw]);
    setFuture(action === 'undo' ? [...future, raw] : action === 'redo' ? future.slice(0, -1) : []);
    setRaw(next);
    sim.reset();
  }
  function locate(id: string) {
    setSelected(byId(order.buttons, id).doorId);
    setMarker(id);
  }
  const positions = order.doors.map(door => sim.trial?.engine.position(door.id) ?? 0);
  return <>
    <div className="project-bar">
      <div className="row">
        <h1>{order.id}</h1>
        <span className={'chip ' + (changed ? 'warning' : 'okay')}>{changed ? '未保存' : '已保存'}</span>
        <span className="muted model">单节三门 · 12 m</span>
      </div>
      <div className="row actions">
        <button disabled={busy || !past.length} onClick={() => change(past.at(-1)!, 'undo')}
          aria-label="撤销" title="撤销"><Icon name="undo" /></button>
        <button disabled={busy || !future.length} onClick={() => change(future.at(-1)!, 'redo')}
          aria-label="重做" title="重做"><Icon name="redo" /></button>
        {!desktop && <button onClick={open} disabled={busy || changed}><Icon name="open" /> 打开副本</button>}
        <button onClick={async () => { if (await save(project)) setSaved(project); }} disabled={busy || !valid}>
          <Icon name="save" /> 保存工程
        </button>
        <button className="primary" disabled={busy || changed} title={changed ? '请先保存工程' : '预览客户文件并核对差异'}
          onClick={() => setPreview(true)}><Icon name="view" /> 预览与导出</button>
        <button aria-label="关闭工程" title={changed ? '请先保存或撤销更改' : '关闭工程'} onClick={close}
          disabled={busy || changed}><Icon name="close" /></button>
      </div>
    </div>
    <div className="workspace">
      <aside className="panel objects">
        <h2><Icon name="bus" /> 车辆与设备</h2>
        <nav aria-label="车门列表">
          {order.doors.map((d, i) => <button key={d.id} aria-pressed={selected === d.id}
            onClick={() => setSelected(d.id)}>
            <Icon name="door" /><span>{i + 1} 号门</span><small>{kindName[d.kind]}</small>
          </button>)}
        </nav>
        <h3>2 号门 · 关联按键</h3>
        <nav aria-label="按键列表">
          {controls.map(b => <button key={b.id} onClick={() => locate(b.id)} aria-pressed={marker === b.id && selected === 'D2'}>
            <Icon name="dot" /><span>{b.id === 'outside' ? '车外自助' : '车内自助'}</span>
            <small>{b.id === 'outside' && !valid ? '—' : (b.id === 'outside' ? target.outsideMs : target.insideMs)! / 1000 + ' s'}</small>
          </button>)}
        </nav>
        <div className="lab-entry">
          <h3>结构验证</h3>
          <button onClick={() => setLab(true)}><Icon name="grid" /> 布局试验 <Icon name="arrow" /></button>
          <p>4 种布局 · 4 种门型</p>
        </div>
      </aside>
      <div className="column central">
        <section className="panel showcase">
          <div className="section-title">
            <h2><Icon name="bus" /> 车辆视图</h2>
            <small>{sim.trial ? '2 号门开度 ' + Math.round(positions[1]! * 100) + '%' : '整车 · 右侧乘客门'}</small>
          </div>
          <Vehicle order={order} positions={positions} selected={selected} onDoor={setSelected} marker={marker} onMarker={locate} />
        </section>
        {valid ? <Timeline sim={sim} /> : <p className="panel inset">请先修正 2 号门车外延时，仿真将使用新的配置。</p>}
      </div>
      <div className="column inspector">
        <DoorSettings order={order} selected={selected} raw={raw} change={change} disabled={busy} />
        <section className="panel compare">
          <div className="section-title">
            <h2><Icon name="clock" /> 延时核对</h2>
            <span className={'chip ' + (result ? result.result === 'pass' ? 'okay' : 'warning' : '')}>
              {result ? result.result === 'pass' ? '符合预期' : '发现差异' : sim.trial ? '观察中' : '待仿真'}
            </span>
          </div>
          <div className="inset">
            <strong>2 号门 · 车外自助开门</strong>
            <div className="values">
              <span>{'预期 ' + sim.flow.expectedMs / 1000 + ' 秒'}</span>
              <span className={result && result.result !== 'pass' ? 'delta' : ''}>
                {result?.actual != null ? '实际 ' + result.actual / 1000 + ' 秒' : '实际 —'}
              </span>
            </div>
            <p>{result?.actual != null
              ? result.actual === result.expected ? '已按预期开始关闭。'
                : '比预期' + (result.actual < result.expected ? '提前 ' : '晚 ') + Math.abs(result.actual - result.expected) / 1000 + ' 秒开始关闭。'
              : '从全开开始计时。编辑延时不会改写独立预期。'}</p>
          </div>
        </section>
      </div>
    </div>
    {preview && <Delivery project={project} dismiss={() => setPreview(false)} />}
    {lab && <LayoutLab source={order} dismiss={() => setLab(false)} />}
  </>;
}
