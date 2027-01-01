import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { byId, parseCustomerPayload, type Customer } from '@cv/core';
import { PassengerVehicle } from '@cv/visuals';
import { Active, Conditions, Dashboard, Doors, Passenger, Scenes, type Category } from './customer/Controls';
import { Demonstrations, type Show } from './customer/Demonstrations';
import { category, doorOp, guidance, type Area, type Language } from './customer/messages';
import { Icon } from './customer/Icons';
import { reviewedLabels, reviewPoint } from './customer/wording';
import { useMonitor } from './customer/useMonitor';
import { usePlayback } from './customer/usePlayback';
import './customer/screen.css';
import './customer/vehicle.css';
import './customer/demonstrations.css';
import './customer/layout.css';

declare const __CV_NOTICES__: string;
declare const __CV_SOUND__: string;

function Player({ order }: { order: Customer }) {
  const app = usePlayback(order);
  useMonitor(app);
  const { run, engine } = app;
  const [language, setLanguage] = useState<Language>(order.language);
  const copy = useMemo(()=>reviewedLabels(order,language),[order,language]);
  const { t } = copy;
  const [focus, setFocus] = useState<string | null>(null);
  const [expanded, expand] = useState<Area | null>(null);
  const [selected, locate] = useState<string | null>(null);
  const firstTab = order.scenes[0] ? category(order.scenes[0].id) : 'alight';
  const [tab, setTab] = useState<Category>(firstTab);
  const [sceneId, chooseScene] = useState<string | null>(null);
  const scene = sceneId && byId(order.scenes, sceneId);
  const initialFlow = order.flows[0]?.id ?? null;
  const [preview, chooseFlow] = useState(initialFlow);
  const [show, setShow] = useState<Show>(initialFlow ? 'flows' : 'log');
  const [loop, setLoop] = useState(false);
  const notices = useRef<HTMLDialogElement>(null);
  const title = t('Customer demo', '客户演示');
  const preset = run.status !== 'free';
  const guided = preset && run.mode === 'guided';
  const target = guided && run.status === 'running' && !run.rows[run.cursor] ? run.current?.command : null;
  const button = selected ? byId(order.buttons, selected) : null;
  const markers = scene ? scene.buttons : [];
  const suggested = scene && order.flows.find(f => f.related.includes(scene.id))?.id || null;

  function locateButton(id: string) {
    locate(id);
    if (focus) setFocus(byId(order.buttons, id).door);
  }
  function selectScene(id: string, position?: string) {
    const s = byId(order.scenes, id);
    const key = position ?? s.buttons[0]!;
    setTab(category(s.id));
    chooseScene(s.id);
    locateButton(key);
  }
  useLayoutEffect(()=>{
    const point=reviewPoint();
    if(!point) return;
    const owner=point[1]!;
    const match=order.scenes.find(s=>s.id===owner||s.buttons.includes(owner));
    if(match) selectScene(match.id,match.id===owner?undefined:owner);
    const key=owner+'#'+point[2];
    let frame=0;
    const reveal=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(locateWord);
    };
    function locateWord() {
      // A pin points back to the same name, but its icon contains no
      // translated text. Reveal the actual label when reviewing wording.
      const find=(value:string)=>document.querySelector<HTMLElement>('[data-word="'+CSS.escape(value)+'"]:not(.device-pin)');
      const item=find(key)??find(owner+'#name');
      if (item) {
        item.dataset.located='true';
        item.scrollIntoView({block:'center'});
      }
    }
    reveal();
    window.addEventListener('resize',reveal);
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('resize',reveal);};
  },[order]);
  function start(guidance: boolean) {
    if (!preview) return;
    chooseScene(null);
    locate(null);
    setFocus(null);
    app.start(preview, guidance, loop);
  }
  function reset() {
    app.start();
    expand(null);
    chooseScene(null);
    setTab(firstTab);
    locate(null);
    chooseFlow(initialFlow);
    setFocus(null);
    setLoop(false);
    setShow(initialFlow ? 'flows' : 'log');
  }

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    document.title = order.id + ' · ' + title + ' · CV Scenario Studio';
  }, [language, title, order.id]);
  useEffect(() => {
    function restore(e: KeyboardEvent) {
      if (e.key === 'Escape' && !notices.current?.open) expand(null);
    }
    window.addEventListener('keydown', restore);
    return () => window.removeEventListener('keydown', restore);
  }, []);
  // Only a step change can locate a new target. A view or language
  // change and an off-sequence operation must not replay a command.
  useEffect(() => {
    if (!run.flow || !preset) return;
    const step = run.flow.steps[run.failedStep ?? (guided ? run.cursor : Math.max(0, run.cursor - 1))];
    const op = step?.command;
    if (op?.kind === 'press') {
      const match = order.scenes.find(s => s.buttons.includes(op.id));
      if (match) selectScene(match.id, op.id);
    }
    if (op?.kind === 'door' && focus) setFocus(op.id);
  }, [run, run.cursor, run.failedStep, run.round, run.generation, preset]);

  function enlarge(area: Area) {
    const current = expanded === area;
    const label = current ? t('Restore layout', '还原布局') : t('Enlarge ', '放大') + copy.area(area);
    return <button className="expand" type="button" aria-label={label} title={label}
      onClick={() => {
        if (area === 'history') setShow('log');
        expand(current ? null : area);
      }}><Icon name={current ? 'close' : 'expand'} /></button>;
  }
  const panel = { app, copy };
  const sounding = engine.ringing && !run.frozen;
  const soundInstalled = order.groups.some(g => g.sound);
  const activeLamps = engine.channels.map(copy.color);
  return <main data-expanded={expanded ?? 'none'}>
    <header>
      <div className="brand"><Icon name="brand" />CV Scenario Studio</div>
      <span className="title">{title}</span>
      <span className="mode" data-alert={run.status === 'difference' || run.status === 'timeout'}>
        {!preset ? t('Explore', '自由操作') :
        run.status === 'difference' ? t('Response differs', '响应有差异') :
        run.status === 'timeout' ? t('Wait timed out', '等待超时') :
        run.status === 'done' ? t('Demo complete', '演示完成') :
          run.frozen ? t('Paused', '已暂停') : guided ? t('Guided', '引导演示') : t('Playing', '自动播放')}</span>
      {expanded && expanded !== 'history' && preset && run.status !== 'done' && !app.fault &&
        <div className="mini-transport">
          {(run.status === 'running' || run.status === 'interval') &&
            <button onClick={() => app.change(r => r.pause())}>{t('Pause', '暂停')}</button>}
          {run.status === 'paused' &&
            <button onClick={() => app.change(r => r.resume())}>{t('Resume', '继续')}</button>}
          {!guided && <button onClick={() => app.change(r => r.takeOver())}>
            {t('Take manual control', '手动接管')}</button>}
        </div>}
      <div className="segments language">
        <button lang="zh-CN" aria-pressed={language === 'zh'} onClick={() => setLanguage('zh')}>中文</button>
        <button lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>EN</button>
      </div>
      {soundInstalled && <button className="audio" type="button" aria-pressed={app.enabled} onClick={app.toggleSound}
        aria-label={app.enabled ? t('Mute', '静音') : t('Enable sound', '开启声音')}>
        <Icon name={app.enabled ? 'sound' : 'muted'} /></button>}
      <button className="reset" type="button" onClick={reset}><Icon name="reset" />{t('Reset demo', '演示复位')}</button>
    </header>
    {app.fault && <div role="alert">{t('Playback interrupted. Reset the demo.', '演示中断，请复位。')}</div>}
    <div className="workspace">
      <div className="controls-column">
        <Conditions {...panel} />
        <Active {...panel} />
        <Doors {...panel} />
      </div>
      <div className="vehicle-column">
        <PassengerVehicle engine={engine} language={language} markers={markers} selected={selected}
          focus={focus} highlight={target?.kind === 'door' ? target.id : null} locked={app.locked}
          expand={enlarge('vehicle')} onFocus={setFocus} onLocate={id => {
            locateButton(id);
            document.querySelector<HTMLElement>('.passenger-key[data-id="' + CSS.escape(id) + '"]')?.focus();
          }} onDoor={id => app.send(doorOp(engine, id))} />
        <Passenger {...panel} buttons={markers} selected={selected} select={locateButton} expand={enlarge('passenger')} />
        <Dashboard {...panel} expand={enlarge('dashboard')} />
      </div>
      <div className="scenario-column">
        <Scenes {...panel} tab={tab} scene={sceneId} onTab={setTab} select={selectScene} />
        <Demonstrations {...panel} selected={preview} choose={chooseFlow} show={show}
          setShow={page => { setShow(page); if (page !== 'log') expand(null); }} suggested={suggested}
          loop={loop} onLoop={() => { app.change(r => { if (preset) r.loop = !loop; }); setLoop(!loop); }}
          start={start} expand={enlarge('history')} />
      </div>
    </div>
    {button && <button type="button" className="compact-response"
      onClick={() => document.getElementById('passenger')?.scrollIntoView({ block: 'center' })}>
      <strong>{button.name[language]} · {copy.backlight(engine.backlight(button.id) as 'dark' | 'red' | 'green')}</strong>
      <span>{guidance(engine, button, copy)}</span>
      <small>{[...activeLamps, sounding ? t('Buzzer', '蜂鸣器') : ''].filter(Boolean).join(' · ')}</small>
    </button>}
    <footer><span>{t('Offline demo · Synthetic order · No vehicle connected', '离线演示 · 合成订单 · 未连接真实车辆')}</span>
      <button onClick={() => notices.current?.showModal()}>{t('Licenses', '许可声明')}</button></footer>
    <dialog ref={notices} aria-label={t('Licenses', '许可声明')}><button onClick={() => notices.current?.close()}>
      {t('Close', '关闭')}</button><pre>{__CV_NOTICES__}</pre></dialog>
    <audio ref={app.media} src={__CV_SOUND__} preload="auto" loop />
  </main>;
}

const root = createRoot(document.getElementById('root')!);
try {
  const order = parseCustomerPayload(document.querySelector<HTMLMetaElement>('meta[name="cv-order"]')?.content ?? null);
  root.render(<Player order={order} />);
} catch (error) {
  root.render(<section role="alert">Unable to open the order · 无法打开订单
    <pre>{error instanceof Error && error.name !== 'SyntaxError' ? error.message.slice(0, 700) :
      'Invalid JSON · 数据格式错误'}</pre></section>);
}
