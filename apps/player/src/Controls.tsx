import { byId, type Order } from '@cv/core';
import type { Playback } from './useRun';

export type Text = (zh: string, en: string) => string;
type Props = { order: Order; run: Playback; t: Text };

export function Conditions({ order, run, t }: Props) {
  const { engine, trial, act } = run;
  const phases = {
    closed: t('已关闭', 'Closed'), opening: t('开启中', 'Opening'), open: t('已打开', 'Open'),
    closing: t('关闭中', 'Closing'), stopped: t('已停位', 'Stopped'),
  };
  return <aside className="conditions stack">
    <section>
      <h1>{order.id}</h1>
      <p>{order.layout.startsWith('solo') ? t('单节客车', 'City bus') : t('铰接客车', 'Articulated bus')}
        {' · '}{order.doors.length}{t(' 门', ' doors')}</p>
      <div className="switch-row">{t('电源', 'Ignition')}
        <button role="switch" aria-label={t('电源', 'Ignition')} aria-checked={engine.power} disabled={!!trial}
          onClick={() => act({ kind: 'power', on: !engine.power })}>{engine.power ? 'ON' : 'OFF'}<i /></button>
      </div>
    </section>
    <section className="requests">
      <div className="section-heading">
        <h2>{t('有效请求', 'Active requests')} <em>{engine.requests.length}</em></h2>
        <button disabled={!engine.requests.length || !!trial} onClick={() => act({ kind: 'clear' })}>
          {t('一键清除效果', 'Clear all')}
        </button>
      </div>
      {engine.requests.length === 0 && <p className="none">{t('暂无请求', 'No active requests')}</p>}
      {engine.requests.map(r => {
        const rule = order.rules.find(s => s.targetId === r.id)!;
        const label = byId(order.texts, byId(order.buttons, rule.buttonId).label);
        return <div key={r.id} className="switch-row">
          <span>{t(label.zh, label.en)}</span>
          <button onClick={() => act({ kind: 'release', request: r.id })}>{t('释放', 'Clear')}</button>
        </div>;
      })}
    </section>
    <section className="door-controls">
      <h2>{t('手动车门控制', 'Manual door controls')}</h2>
      {order.doors.map((door, i) => {
        const d = engine.door(door.id);
        const name = t((i + 1) + ' 号门', 'Door ' + (i + 1));
        const on = d.phase === 'opening' || d.phase === 'open';
        return <div key={door.id} className="door-row">
          <div className="switch-row">
            <strong>{name}</strong>
            <span>{d.sensor ? t('防夹保持', 'Obstructed') : phases[d.phase]}</span>
            <button role="switch" aria-label={name} aria-checked={on} disabled={!engine.power || !!trial}
              onClick={() => act({ kind: 'door', door: d.id, open: !on })}><i /></button>
          </div>
          <div className="meter"><div style={{ width: engine.position(d.id) * 100 + '%' }} /></div>
          {door.sensor && <div className="switch-row">
            <button className="sensor" aria-label={name + t('防夹', ' obstruction')} aria-pressed={d.sensor}
              disabled={!engine.power || !!trial} onClick={() => act({ kind: 'hold', reason: 'sensor', door: door.id, on: !d.sensor })}>
              {d.sensor ? t('解除防夹', 'Clear obstruction') : t('模拟防夹', 'Obstruct')}
            </button>
            {d.due !== null && <time>{((d.due - engine.now) / 1000).toFixed(1)} s</time>}
          </div>}
        </div>;
      })}
    </section>
  </aside>;
}

export function Indicators({ run, t }: Pick<Props, 'run' | 't'>) {
  const { engine, enabled } = run;
  return <section className="feedback">
    <h2><i>3</i>{t('观察车辆响应', 'Observe the response')}</h2>
    <div className="lights" aria-live="polite">
      <div className={engine.requests.length ? 'lit' : ''}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 17h16c-5-4 1-13-8-13s-3 9-8 13ZM10 20q2 2 4 0M12 4V2" />
        </svg>
        {engine.requests.length ? t('下车请求亮', 'Request on') : t('下车请求灭', 'Request off')}
      </div>
      <div className={engine.bell && enabled ? 'lit' : ''}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8M19 5q7 7 0 14" /></svg>
        {run.audioError ? t('声音不可用', 'Audio unavailable') : !enabled ? t('已静音', 'Muted')
          : engine.bell ? t('鸣响中', 'Buzzing') : t('蜂鸣器静默', 'Buzzer silent')}
      </div>
      <div className={engine.stop ? 'lit stop' : 'stop'}>
        <b aria-hidden="true">STOP</b><span>{engine.stop ? t('STOP 亮', 'STOP on') : t('STOP 灭', 'STOP off')}</span>
      </div>
    </div>
  </section>;
}
