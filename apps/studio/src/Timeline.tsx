import { Icon } from './Icons';
import type { Simulation } from './simulation';

export function Timeline({ sim }: { sim: Simulation }) {
  const { trial, running, now, end, flow, result } = sim;
  const steps = [
    ['press', '车外按键'], ['opened', '车门全开'], ['closing', '开始关闭'], ['closed', '完全关闭'],
  ] as const;
  const done = now === end;
  return <section className="sequence panel" aria-label="本次仿真">
    <div className="section-title">
      <h2><Icon name="signal" /> 仿真轨迹</h2>
      <small>{trial && <span>第 {trial.generation} 次</span>}<time>{(now / 1000).toFixed(2)} s</time></small>
    </div>
    <div className="steps">
      {steps.map(([kind, title], i) => {
        const event = trial?.engine.events.find(e => e.kind === kind);
        return <div className={event ? 'reached' : ''} key={kind}>
          <span className="number">{event ? <Icon name="check" size={13} /> : i + 1}</span>
          <b>{title}</b>
          <time>{event ? (event.at / 1000).toFixed(1) + ' s' : '—'}</time>
        </div>;
      })}
    </div>
    <div className="transport">
      <div className="row">
        {!trial ? <button className="primary" onClick={sim.start}><Icon name="play" /> 开始仿真</button>
          : done ? <button className="primary" onClick={sim.retry}><Icon name="retry" /> 重试本步</button>
          : <button className="primary" onClick={sim.toggle}><Icon name={running ? 'pause' : 'play'} />{running ? '暂停' : '继续'}</button>}
        <button disabled={!trial || done} onClick={sim.finish} aria-label="快进至结束" title="快进至结束"><Icon name="fast" /></button>
        <select aria-label="仿真速度" value={sim.speed} onChange={e => sim.setSpeed(Number(e.target.value))}>
          {[1, 2, 4].map(value => <option key={value} value={value}>{value}×</option>)}
        </select>
      </div>
      <small>全开至开始关闭<span>预期 {flow.expectedMs / 1000} 秒</span></small>
    </div>
    <div className="progress"><div style={{ width: now * 100 / end + '%' }} /></div>
    {trial && <details>
      <summary>事件明细 · {trial.engine.events.length} 条{trial.history.length > 0 && ' · 含历史尝试'}</summary>
      {[...trial.history, { generation: trial.generation, events: trial.engine.events }].map(({ generation, events }) =>
        <div className="log" key={generation}>
          <b>尝试 {generation}</b>
          {events.map(event => <code key={event.id}>#{event.id} · {event.at} ms · {event.kind} · {event.subject} · {event.command} · 父事件 {event.parents.join(',') || '—'} · 任务 {event.task}</code>)}
        </div>)}
    </details>}
    <span className="sr-only" role="status">{result && (result.result === 'pass' ? '符合预期' : '仿真已发现差异')}</span>
  </section>;
}
