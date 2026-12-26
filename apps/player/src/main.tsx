import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { byId, challengeSchema, parsePayload, type Button, type Order, type Ready } from '@cv/core';
import { Vehicle } from '@cv/visuals';
import { useRun } from './useRun';
import { Conditions, Indicators, type Text } from './Controls';
import { Demo } from './Demo';
import './player.css';

declare const __CV_NOTICES__: string;
declare const __CV_IMAGE__: string;
declare const __CV_SOUND__: string;

function usePreview(order: Order) {
  useEffect(() => {
    if (window === window.parent) return;
    function receive(event: MessageEvent) {
      if (event.source !== window.parent) return;
      const request = challengeSchema.safeParse(event.data);
      if (!request.success) return;
      // Only a genuinely isolated frame can attest to readiness.
      try { void parent.document; return; } catch { /* expected opaque origin */ }
      const stage = document.querySelector('.cv-vehicle');
      if (!stage || stage.getBoundingClientRect().height < 80 || getComputedStyle(stage).display !== 'flex' ||
          !document.querySelector('.scenarios button:enabled') || !document.images[0]?.naturalWidth) return;
      const message: Ready = {
        ...request.data, type: 'cv-ready-v1', order: JSON.stringify(order), interactive: true, isolated: true,
      };
      window.parent.postMessage(message, '*');
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [order]);
}

function Player({ order }: { order: Order }) {
  const [en, setEn] = useState(false);
  const [selected, setSelected] = useState<Button | null>(null);
  const [doorId, setDoor] = useState(order.doors[1]!.id);
  const [flowId, setFlow] = useState(order.flows[0]?.id);
  const dialog = useRef<HTMLDialogElement>(null);
  const run = useRun(order);
  const { engine, trial } = run;
  const t: Text = (zh, english) => en ? english : zh;
  const label = (key: string) => {
    const item = byId(order.texts, key);
    return t(item.zh, item.en);
  };
  const flow = order.flows.find(f => f.id === flowId);
  const rule = order.rules.find(r => r.buttonId === selected?.id);

  function choose(id: string) {
    const b = byId(order.buttons, id);
    setSelected(b);
    setDoor(b.doorId);
  }
  function free() {
    run.free();
    setSelected(null);
    setDoor(order.doors[1]!.id);
  }
  function operate(id: string) {
    setDoor(id);
    if (trial) return;
    const door = engine.door(id);
    run.act({ kind: 'door', door: id, open: door.phase !== 'opening' && door.phase !== 'open' });
  }

  useEffect(() => { document.documentElement.lang = en ? 'en' : 'zh-CN'; }, [en]);
  usePreview(order);
  return <>
    <header>
      <div className="brand"><img width="34" height="34" src={__CV_IMAGE__} alt="" />
        <b>CV Scenario Studio</b><span>{t('车辆演示', 'Vehicle demo')}</span>
      </div>
      <div className="actions">
        <span className="mode">{trial ? t('预设演示', 'Playback') : t('自由操作', 'Explore')}</span>
        <div className="language" role="group" aria-label={t('语言', 'Language')}>
          <button aria-pressed={!en} onClick={() => setEn(false)}>中文</button>
          <button aria-pressed={en} aria-label="English" onClick={() => setEn(true)}>EN</button>
        </div>
        <button onClick={run.toggleAudio} aria-pressed={run.enabled}>
          {run.enabled ? t('声音开', 'Sound on') : t('已静音', 'Muted')}
        </button>
        <button onClick={free}>↺ {t('重置演示', 'Reset demo')}</button>
      </div>
    </header>
    <main>
      <Conditions order={order} run={run} t={t} />
      <div className="stack vehicle">
        <section className="stage">
          <Vehicle order={order} selected={doorId} marker={selected?.id} onDoor={operate} onMarker={choose}
            english={en} manual={!trial} positions={order.doors.map(d => engine.position(d.id))} />
        </section>
        <section className="equipment">
          <h2><i>2</i>{t('按下乘客按钮', 'Press a passenger button')}</h2>
          {selected && rule ? <div className="physical">
            <div className="mount">
              <button className={'switch-face ' + rule.action} aria-label={t('按下乘客按钮', 'Press passenger button')}
                disabled={!!trial || !engine.power} onClick={() => run.act({ kind: 'press', button: selected.id })}>
                {rule.action === 'request' ? (rule.targetId === 'accessible' ? '♿︎' : 'STOP') : '◀ ▶'}
              </button>
            </div>
            <div><strong>{label(selected.label)}</strong>
              <p>{selected.mount === 'leaf' ? t('车外 · 门板安装', 'Outside · Door mounted') : t('车内 · 车身固定', 'Inside · Body mounted')}</p>
              <p>{trial ? t('预设演示控制中', 'Playback in progress') : !engine.power ? t('电源已关闭', 'Ignition off') :
                t('按下左侧实体按键', 'Press the physical button')}</p>
            </div>
          </div> : <div className="empty-state">
            <span aria-hidden="true">◎</span>
            <div><strong>{t('请先选择一个场景', 'Choose a scenario first')}</strong>
              <p>{t('对应的乘客按钮会显示在这里', 'The passenger button will appear here')}</p></div>
          </div>}
        </section>
        <Indicators run={run} t={t} />
      </div>
      <aside className="stack guide">
        <section className="scenarios">
          <h2><i>1</i>{t('选择场景', 'Select a scenario')}</h2>
          {['request', 'door'].map(group => {
            const buttons = order.buttons.filter(b =>
              order.rules.some(r => r.buttonId === b.id && (r.action === 'request') === (group === 'request')));
            return buttons.length > 0 && <div key={group}>
              <h3>{group === 'request' ? t('下车请求', 'Stop requests') : t('自助开门', 'Passenger door controls')}</h3>
              <div className="choices">
                {buttons.map(b => <button key={b.id} disabled={!!trial} aria-pressed={b.id === selected?.id}
                  onClick={() => choose(b.id)}>{label(b.label)}</button>)}
              </div>
            </div>;
          })}
        </section>
        {order.flows.length > 1 && <select aria-label={t('切换演示', 'Choose demo')} disabled={!!trial}
          value={flowId} onChange={e => setFlow(e.target.value)}>
          {order.flows.map(f => <option key={f.id} value={f.id}>{label(f.title)}</option>)}
        </select>}
        {flow && <Demo order={order} flow={flow} run={run} t={t} free={free} play={retry => {
          choose(flow.buttonId);
          run.play(flow, retry);
        }} />}
      </aside>
    </main>
    <footer>
      <span>{t('离线演示 · 合成订单 · 未连接实车', 'Offline demo · Sample order · No vehicle connected')}</span>
      <button onClick={() => dialog.current?.showModal()}>{t('许可与来源', 'Licenses & credits')}</button>
    </footer>
    <dialog ref={dialog} aria-label={t('许可与来源', 'Licenses & credits')}>
      <button onClick={() => dialog.current?.close()}>{t('关闭', 'Close')}</button>
      <pre>{__CV_NOTICES__}</pre>
    </dialog>
    <audio preload="auto" src={__CV_SOUND__} ref={run.audio} />
  </>;
}

document.addEventListener('DOMContentLoaded', () => {
  const root = createRoot(document.querySelector('#root')!);
  try {
    const order = parsePayload(document.querySelector<HTMLMetaElement>('meta[name=cv-order]')?.content ?? null);
    root.render(<Player order={order} />);
  } catch {
    root.render(<p role="alert">订单校验失败，无法启动。 / Invalid order. Unable to start.</p>);
  }
});
