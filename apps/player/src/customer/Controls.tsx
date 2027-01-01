import { byId, type CustomerButton } from '@cv/core';
import type { ReactNode } from 'react';
import { ButtonSymbol, DeviceFace } from '@cv/visuals';
import { Icon, type IconName } from './Icons';
import { category, doorOp, guidance } from './messages';
import type { Copy } from './wording';
import type { Playback } from './usePlayback';

export type Panel = { app: Playback; copy: Copy };
export type Category = ReturnType<typeof category>;
const hintFor = ({ run }: Playback) => run.status === 'running' && run.mode === 'guided' && !run.rows[run.cursor] ? run.current?.command : null;

export function Switch({ label, on, onToggle, disabled, hint }: {
  label: string; on: boolean; onToggle: () => void; disabled: boolean; hint: boolean;
}) {
  return <button type="button" role="switch" className="switch" aria-checked={on}
    aria-label={label} onClick={onToggle} disabled={disabled} data-hint={hint}>
    <i aria-hidden="true" />
  </button>;
}

export function Conditions({ app, copy }: Panel) {
  const { engine, send, locked } = app;
  const { order } = engine;
  const { language, t } = copy;
  const hint = hintFor(app);
  const controls = [{ id: null, label: t('Ignition', 'ON 档电源'), value: engine.power },
    ...order.switches.map(s => ({ id: s.id, label: s.name[language], value: engine.switches.includes(s.id) }))];
  return <section className="card conditions">
    <div className="id-row"><div><h1>{order.id}</h1><p data-word={order.id+'#name'}>{order.model[language]} · {order.doors.length}{t(' doors', ' 门')}</p></div>
      <Icon name="bus" /></div>
    {controls.map(({ id, label, value }) => <div className="condition" data-word={id?id+'#name':undefined} key={id ?? '@ignition'}>
      <span>{label}</span><span className="state-label">{value ? 'ON' : 'OFF'}</span>
      <Switch label={label} on={value} disabled={locked}
        hint={id === null ? hint?.kind === 'power' : hint?.kind === 'switch' && hint.id === id}
        onToggle={() => send(id === null ? { kind: 'power', on: !value } : { kind: 'switch', id, on: !value })} />
    </div>)}
  </section>;
}

export function Active({ app, copy }: Panel) {
  const { engine, send, locked } = app;
  const { t } = copy;
  return <section className="card requests">
    <h2><Icon name="pulse" />{t('Active requests', '有效请求')} <b>{engine.requests.length}</b>
      <button className="minor" onClick={() => send({ kind: 'clear' })} disabled={locked}
        data-hint={hintFor(app)?.kind === 'clear'}>{t('Clear requests', '清除请求')}</button>
    </h2>
    <div className="request-list scroll">
      {!engine.requests.length && <p className="empty">{t('No active requests', '暂无有效请求')}</p>}
      {engine.requests.map(r => <div className="request-item" data-word={r.group+'#name'} key={r.id}>
        <Icon name={r.pending ? 'clock' : 'check'} />
        <div>{copy.group(r.group)}
          <small>{!engine.power ? t('Retained', '断电保留') : r.pending ? t('Waiting for permission', '等待开门条件') :
            t('Accepted', '已生效')}</small>
        </div>
        <span>{r.pending && r.due !== null ? copy.remaining(r.due - engine.now) + t(' left', ' 剩余') :
          copy.duration(Math.floor((engine.now - r.at) / 100) * 100)}</span>
      </div>)}
    </div>
  </section>;
}

export function Doors({ app, copy }: Panel) {
  const { engine, send, locked } = app;
  const { t } = copy;
  const list = engine.order.doors;
  const hint = hintFor(app);
  return <section className="card doors"><h2><Icon name="door" />{t('Manual door controls', '手动车门控制')}
    <small>{list.filter(d => engine.door(d.id).phase === 'open').length} / {list.length} {t('open', '全开')}</small></h2>
    <div className="door-list scroll">
      {list.map(d => {
        const gate = engine.door(d.id);
        const opened = gate.phase === 'open' || gate.phase === 'opening';
        const name = copy.door(d.id);
        const conditions = engine.holds(d.id);
        const moving = gate.phase === 'opening' || gate.phase === 'closing' || gate.phase === 'stopped';
        const list = conditions.length ? copy.reasonList(conditions) : '';
        const timing = gate.due === null ? '' : copy.remaining(gate.due - engine.now);
        const mode = gate.source && copy.source(gate.source);
        const info = !engine.power ? t('Ignition off', '车辆未上电') : list ||
          (gate.protected && moving ? t('Reopening', '防夹重开') :
            gate.phase === 'open' ? timing ? mode + ' · ' + t('Closes in ', '关门还剩 ') + timing :
              t('Manual close', '手动关门') : '');
        const sensor = gate.sensor ? t('Clear obstruction', '解除防夹') : t('Simulate obstruction', '触发防夹');
        return <div key={d.id} className="door-row" data-door={d.id} data-active={opened}>
          <div className="condition"><Icon name="door" /><strong>{name}</strong>
            <span className="state-label">{copy.phase(gate.phase)}
              {moving && ' ' + Math.round(engine.position(d.id) * 100) + '%'}</span>
            <Switch label={name} on={opened} disabled={locked} hint={hint?.kind === 'door' && hint.id === d.id}
              onToggle={() => send(doorOp(engine, d.id))} />
          </div>
          {(d.sensor || info) && <div className="sensor-line">
            <span data-warn={!!list || !engine.power} data-time={!!timing}
              data-word={engine.power && conditions[0]?copy.permissionKey(conditions[0]):undefined}>
              {info || t('Obstruction sensor', '防夹传感器')}</span>
            {d.sensor && <button type="button" className="minor" aria-label={sensor + ' · ' + name}
              aria-pressed={gate.sensor} disabled={locked} data-hint={hint?.kind === 'sensor' && hint.id === d.id}
              onClick={() => send({ kind: 'sensor', id: d.id, on: !gate.sensor })}>{sensor}</button>}
          </div>}
        </div>;
      })}
    </div>
  </section>;
}

type Choice = { tab: Category; scene: string | null; onTab: (key: Category) => void; select: (id: string) => void };
export function Scenes({ app, copy, tab, scene, onTab, select }: Panel & Choice) {
  const { order } = app.engine;
  const { t, language } = copy;
  const groups = { alight: t('Stop requests', '下车请求'), board: t('Boarding', '上车请求'), door: t('Door requests', '自助开门') };
  if (!order.scenes.length) return null;
  return <section className="card scenarios">
    <h2><span className="number">1</span>{t('Select a scenario', '选择场景')}
      <small>{order.scenes.length} {t('scenarios', '项')}</small></h2>
    <div className="segments categories">
      {(Object.keys(groups) as Category[]).filter(k => order.scenes.some(s => category(s.id) === k)).map(k =>
        <button type="button" aria-pressed={tab === k} onClick={() => onTab(k)} key={k}>{groups[k]}</button>)}
    </div>
    <div className="scenario-grid scroll">
      {order.scenes.filter(s => category(s.id) === tab).map(s => {
        const b = byId(order.buttons, s.buttons[0]!);
        const name = tab === 'door' ? 'door' : s.id === 'S13' ? 'stroller' :
          b.symbol === 'combo' ? 'chair' : b.symbol === 'stop' ? 'bell' : b.symbol;
        return <button key={s.id} type="button" data-scene={s.id} data-word={s.id+'#name'} aria-pressed={scene === s.id}
          onClick={() => select(s.id)}>
          <Icon name={name} /><span>{s.name[language]}</span>{scene === s.id && <Icon name="check" />}
        </button>;
      })}
    </div>
  </section>;
}

function Key({ button: b, app, copy, selected, select }: Panel & {
  button: CustomerButton; selected: boolean; select: (id: string) => void;
}) {
  const { engine, send, locked } = app;
  const { t, language } = copy;
  const group = byId(engine.order.groups, b.group);
  const shared = engine.order.scenes.filter(s => s.buttons.includes(b.id)).length > 1;
  const hint = hintFor(app);
  const color = engine.backlight(b.id) as 'red' | 'green' | 'dark';
  const op = group.operate;
  const policy = op ? byId(engine.order.doors, op.door)[op.source] : null;
  const description = shared ? t('Shared button · Same response for both requests', '共用按键 · 两个场景响应相同') :
    op && policy ? (policy.close ? t('Auto-close delay ', '自动关门延时 ') + copy.duration(policy.close.ms) :
      t('Manual close', '手动关门')) + (policy.memory ? ' · ' + (policy.memory === 'until-cancel' ?
        t('Stored until cleared', '暂存至解除') : t('Memory ', '暂存 ') + copy.duration(policy.memory)) :
        t(' · No memory', ' · 不保留请求')) :
    group.clear.length ? (group.clear.length === engine.order.doors.length ? t('Any door', '任意门') :
      group.clear.map(copy.door).join(' / ')) + (group.at === 'opening' ? t(' clears this request on opening', '开始开启即清除') :
      t(' clears this request when fully open', '全开时清除')) : t('Use Clear requests to end', '使用清除请求结束');
  return <div className="physical" data-word={b.id+'#name'} data-selected={selected}>
    <button type="button" className="passenger-key" aria-label={t('Press ', '按下') + b.name[language]}
      data-id={b.id} data-mount={b.mount} data-light={color} disabled={locked}
      data-hint={hint?.kind === 'press' && hint.id === b.id}
      onClick={() => { select(b.id); send({ kind: 'press', id: b.id }); }}>
      <span className="housing"><span className="key-face" data-shape={b.face?.shape}>
        {b.face ? <DeviceFace face={b.face} symbol={b.symbol} /> : <ButtonSymbol symbol={b.symbol} />}
      </span></span>
    </button>
    <div className="key-info">
      <div><strong>{b.name[language]}</strong>
        <small data-color={color}>{copy.backlight(color)}</small></div>
      <p data-word={b.id+'#location'}><Icon name="pin" />{copy.placement(b)}</p>
      <p>{description}</p>
    </div>
  </div>;
}

export function Passenger({ app, copy, buttons, selected, select, expand }: Panel & {
  buttons: string[]; selected: string | null; select: (id: string) => void; expand: ReactNode;
}) {
  const { t } = copy;
  const current = selected && byId(app.engine.order.buttons, selected);
  return <section className="card passenger" id="passenger">
    <h2><span className="number">2</span>{t('Press a passenger button', '按下乘客按钮')}{expand}</h2>
    {!current ? <div className="select-tip">
      <Icon name="pin" /><div><strong>{t('Choose a scenario to find its button', '选择场景，定位乘客按钮')}</strong>
        <p>{t('Then press the close-up here to see the response.', '在这里按下实体按钮特写，观察车辆响应。')}</p></div>
    </div> : <>
      <div className="keys scroll">{buttons.map(id => <Key key={id} button={byId(app.engine.order.buttons, id)}
        app={app} copy={copy} select={select} selected={id === selected} />)}</div>
      <div className="response" data-word={copy.guidanceKey(app.engine.missing(current.group),current.group)} data-warning={app.engine.missing(current.group).length > 0 ||
        app.engine.holds(current.door).length > 0} role="status">
        <Icon name={app.engine.missing(current.group).length ? 'alert' : 'check'} />
        {guidance(app.engine, current, copy)}
      </div>
    </>}
  </section>;
}

export function Dashboard({ app, copy, expand }: Panel & { expand: ReactNode }) {
  const { engine } = app;
  const { t } = copy;
  const driver = engine.order.channels.find(c => c.icon === 'driver');
  const lit = !!driver && engine.channels.includes(driver.id);
  const lamps = engine.order.channels.filter(c => c.icon !== 'driver');
  const sound = engine.order.groups.some(g => g.sound);
  return <section className="card dashboard">
    <h2><span className="number">3</span>{t('Observe the response', '观察车辆响应')}{expand}</h2>
    <div className="instrument-row">
      {lamps.length > 0 && <div className="instruments"><strong>{t('Dashboard indicators', '仪表指示灯')}</strong>
        <div>{lamps.map(c => {
          const active = engine.channels.includes(c.id);
          return <div key={c.id} className="indicator" data-channel={c.id} data-word={c.id+'#feedback'} data-lit={active}>
            <Icon name={c.icon as IconName} /><span>{copy.color(c.id)}{active && ' · ' + copy.state(true)}</span>
          </div>;
        })}</div></div>}
      {sound && <div className="buzzer" data-lit={engine.ringing}>
        <strong>{t('Buzzer', '蜂鸣器')}</strong><Icon name="sound" />
        <span>{engine.ringing ? app.run.frozen ? t('Paused', '已暂停') : t('Sounding', '鸣响中') :
          t('Silent', '未鸣响')}</span>
        {!app.enabled && <small>{t('Muted', '已静音')}</small>}
        {app.device === 'blocked' && <small role="status">{t('Audio blocked', '音频不可用')}</small>}
      </div>}
      {driver && <div className="driver" data-word={driver.id+'#feedback'}><strong>{copy.color(driver.id)}</strong>
        <b className="driver-lamp" data-lit={lit}>STOP</b><span>{copy.state(lit)}</span></div>}
    </div>
  </section>;
}
