import { byId, type Flow, type Order } from '@cv/core';
import type { Playback } from './useRun';
import type { Text } from './Controls';

type Props = {
  order: Order; flow: Flow; run: Playback; t: Text;
  play: (retry: boolean) => void; free: () => void;
};

export function Demo({ order, flow, run, t, play, free }: Props) {
  const { engine, trial, paused, result, done } = run;
  const title = byId(order.texts, flow.title);
  const action = byId(order.texts, byId(order.buttons, flow.buttonId).label);
  const items = [
    ['press', t(action.zh, action.en)],
    ['opened', t('车门全开，开始计时', 'Fully open · start timing')],
    ['closing', t('开始自动关闭', 'Automatic closing starts')],
    ['closed', t('车门关闭', 'Door closed')],
  ] as const;
  return <section className="demo">
    <h2>{t('预设演示', 'Preset demonstration')}</h2>
    <h3>{t(title.zh, title.en)}</h3>
    <p>{trial ? t('自动演示中锁定手动操作', 'Manual controls are locked during playback') :
      t('开始时重置车辆与请求', 'Starting resets doors and requests')}</p>
    <div className="play-controls">
      {!trial || done ? <button className="primary" onClick={() => play(!!trial)}>
        <span aria-hidden="true">▶</span>{trial ? t('重试本步', 'Retry step') : t('播放演示', 'Play demo')}
      </button> : <button className="primary" onClick={run.pause}>
        {paused ? t('继续演示', 'Resume') : t('暂停演示', 'Pause')}
      </button>}
      {trial && <button onClick={free}>{t('返回自由操作', 'Explore')}</button>}
    </div>
    <ol>
      {items.map(([kind, copy], i) => {
        const fact = trial && engine.events.find(e => e.kind === kind && e.command === flow.id);
        return <li className={fact ? 'played' : ''} key={kind}>
          <i>{i + 1}</i><span>{copy}</span><time>{fact ? fact.at / 1000 + ' s' : '—'}</time>
        </li>;
      })}
    </ol>
    <div className={'comparison ' + (result ? result.result : '')} role="status">
      <strong>{!result ? t('全开至开始关闭', 'Open to start of closing') :
        result.result === 'pass' ? t('符合预期', 'Matches') : result.result === 'timeout' ? t('未完成', 'Timed out') : t('发现差异', 'Difference')}</strong>
      <div><span>{t('预期 ', 'Expected ') + flow.expectedMs / 1000 + t(' 秒', ' s')}</span>
        <span>{t('实际 ', 'Actual ') + (result?.actual != null ? result.actual / 1000 + t(' 秒', ' s') : '—')}</span></div>
    </div>
  </section>;
}
