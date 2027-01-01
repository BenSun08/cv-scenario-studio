import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { byId, type DemoFlow, type DemoStep, type Observation, type VehicleEvent } from '@cv/core';
import type { Outcome, Verdict } from '@cv/scenario';
import { Icon } from './Icons';
import type { Panel } from './Controls';
import { describeEvent, visibleEvent } from './messages';
import type { Copy } from './wording';

export type Show = 'flows' | 'log';
type Props = Panel & {
  selected: string | null; choose: (id: string) => void; suggested: string | null;
  show: Show; setShow: (page: Show) => void; expand: ReactNode; loop: boolean; onLoop: () => void;
  start: (guided: boolean) => void;
};

function Activity({ app, copy }: Panel) {
  const { engine, run } = app;
  const { t, language } = copy;
  const [view, setView] = useState(engine.attempt);
  const saved = run.history.find(h => h.attempt === view);
  const source = saved?.trace.events ?? engine.events;
  const { groups } = engine.order;
  const timeouts = saved?.state.timeouts ?? run.timeouts;
  const label = (attempt: number, current: boolean) =>
    t('Attempt ' + attempt, '第 ' + attempt + ' 次') + (current ? t(' · Current', ' · 当前') : t(' · Previous', ' · 历史'));
  const events = useMemo(() => {
    // Keep events and timeouts in a single timeline. A later language
    // change uses captured responses, never the current state of the bus.
    const responded = new Set(source.filter(e => ['accepted', 'pending', 'ring', 'queued', 'retime',
      'refresh', 'on', 'opening', 'closing', 'timer', 'takeover', 'demand'].includes(e.kind)).map(e => e.command));
    function activityText(e: VehicleEvent) {
      // The pinned fleet3.1 phrase for retime describes feedback lamps only.
      if (e.kind === 'retime' && groups.some(g => g.id === e.subject)) {
        return copy.group(e.subject) + t(' · Request timer restarted · ', ' · 请求重新计时 · ') + copy.duration(Number(e.value));
      }
      return describeEvent(e, copy) +
        (e.kind === 'repeat' && !responded.has(e.command) ? t(' · No new response', ' · 无新增响应') : '');
    }
    function eventWord(e:VehicleEvent) {
      if (e.kind==='off'||e.kind==='on') return e.subject+'#feedback';
      if (e.kind==='rejected'||e.kind==='pending') {
        const reason=String(e.value).split(',')[0]!;
        if(reason==='rule') return engine.order.id+'#permission';
        const key=reason.replace(/^switch:/,'');
        if(engine.order.switches.some(s=>s.id===key)) return key+'#permission';
      }
      if(['pressed','backlight','switched','accepted','repeat','released','expired','pending','refresh'].includes(e.kind))
        return e.subject+'#name';
      return undefined;
    }
    const records: { key: string; at: number; kind: string; text: string; word:string|undefined }[] = source.filter(visibleEvent).map(e => ({
      key: 'e' + e.id, at: e.at, kind: e.kind, word:eventWord(e), text: activityText(e),
    }));
    for (const [i, item] of timeouts.entries()) {
      records.push({ key: 't' + i, at: item.at, kind: 'timeout',word:item.step+'#timeout',
        text: (copy.caption(item.step,'timeout')??t('Timed out', '等待超时'))+' · '+byId(run.flow!.steps, item.step).name[language] });
    }
    return records.sort((a, b) => a.at - b.at);
  }, [run, source, source.length, timeouts, timeouts.length, language, groups]);
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (saved && log.current) log.current.scrollTop = 0;
    else if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [events.length, saved]);
  return <>
    {run.history.length > 0 && <select className="attempts" aria-label={t('View attempt', '查看尝试记录')}
      value={saved?.attempt ?? engine.attempt} onChange={e => {
        follow.current = true;
        setView(Number(e.target.value));
      }}>
      <option value={engine.attempt}>{label(engine.attempt, true)}</option>
      {run.history.map(h => <option key={h.attempt} value={h.attempt}>{label(h.attempt, false)}</option>)}
    </select>}
    <div className="activity scroll" ref={log} role="log"
      aria-label={label(saved?.attempt ?? engine.attempt, !saved)}
      onScroll={e => { const p = e.currentTarget; follow.current = p.scrollHeight - p.scrollTop - p.clientHeight < 40; }}>
      {saved?.state.rows.filter(r => r.result === 'difference').map(row => {
        const step = byId(run.flow!.steps, row.step);
        return <div className="past-result" key={row.step}>
          <strong>{step.name[language]}</strong>
          <Results step={step} row={row} copy={copy} />
        </div>;
      })}
      {events.length === 0 && <p className="empty">{t('Your actions will appear here.', '操作与车辆响应将显示在这里。')}</p>}
      {events.map(e => <p key={e.key} data-event={e.kind} data-at={e.at} data-word={e.word}>
        <time>{(e.at / 1000).toFixed(e.at % 10 ? 3 : 2)} s</time>
        <span>{e.text}</span></p>)}
    </div>
  </>;
}

function expected(check: Observation, copy: Copy) {
  if (check.kind === 'duration') return copy.duration(check.ms) + ' ± ' + copy.duration(check.tolerance);
  if (check.kind === 'count') return check.count + copy.t(' event(s)', ' 次');
  if (check.kind === 'sequence') return check.targets.length + copy.t(' in order', ' 项依次发生');
  if (check.kind === 'silent') return '0 · ' + copy.duration(check.within);
  return copy.t('Condition met', '满足条件');
}
function actual(check: Observation, result: Verdict, copy: Copy) {
  const { t } = copy;
  if (result.actual === null) return result.reason === 'timeout' ? t('No end observed', '未观察到结束') : t('Missing', '缺失');
  if (check.kind === 'duration') return copy.duration(result.actual);
  if (check.kind === 'state') return result.actual ? t('Condition met', '满足条件') : t('Not met', '未满足');
  if (result.reason === 'order') return t('Wrong order', '顺序不符');
  return result.actual + t(' event(s)', ' 次');
}

const comparison = (reason: Verdict['reason'], copy: Copy) => ({
  early: copy.t('Ended early', '提前结束'), late: copy.t('Ended late', '延迟结束'),
  missing: copy.t('Missing response', '缺少响应'), extra: copy.t('Extra response', '额外响应'),
  timeout: copy.t('Timed out', '观察超时'), matched: copy.t('Matched', '相符'), order: copy.t('Wrong order', '顺序不符'),
})[reason];

function Results({ step, row, copy }: { step: DemoStep; row: Outcome | undefined; copy: Copy }) {
  const { t, language } = copy;
  return <>{step.checks.map(check => {
    const result = row?.checks.find(r => r.id === check.id);
    return <div className="prediction" data-word={check.id+'#name'} key={check.id} data-result={result?.reason}>
      <p>{check.name[language]}</p>
      {!result && (check.expect.kind === 'duration' || check.expect.within > 0) &&
        <div className="preview-target">
          {check.expect.kind === 'duration' && <span>{t('Expected', '预期')} {expected(check.expect, copy)}</span>}
          <span>{t('Observation window', '观察时长')} {copy.duration(check.expect.within)}</span>
        </div>}
      {result && <div className="comparison">
        <span>{t('Expected', '预期')} <b>{expected(check.expect, copy)}</b></span>
        <span>{t('Actual', '实际')} <b>{actual(check.expect, result, copy)}</b></span>
        <span data-word={check.id+'#difference'}>{comparison(result.reason, copy)}
          {result.reason!=='matched' && copy.caption(check.id,'difference') && ' · '+copy.caption(check.id,'difference')}</span>
      </div>}
    </div>;
  })}</>;
}

function InitialSummary({ flow, copy }: { flow: DemoFlow; copy: Copy }) {
  const { t } = copy;
  const { power, open, on, obstructed } = flow.initial;
  return <p className="initial" data-word={flow.id+'#initial'}>{[
    copy.caption(flow.id,'initial'),
    !power && t('Ignition off', '未上电'),
    open.length ? open.map(copy.door).join(', ') + t(' open', ' 全开') : t('Doors closed', '所有门关闭'),
    on.length ? on.map(copy.toggle).join(', ') + t(' on', ' 开启') : t('Switches off', '开关关闭'),
    obstructed.length > 0 && obstructed.map(copy.door).join(', ') + t(' obstructed', ' 防夹触发'),
  ].filter(Boolean).join(' · ')}</p>;
}

function PlaybackBar({ app, copy, start, review }: Pick<Props, 'app' | 'copy' | 'start'> & { review: () => void }) {
  const { t } = copy;
  const { change, run } = app;
  const { status, mode, flow } = run;
  if (!flow || status === 'free') return null;
  const guided = mode === 'guided';
  const done = status === 'done' || status === 'interval';
  const stats = run.summary;
  const current = Math.min(flow.steps.length, (run.failedStep ?? run.cursor) + 1);
  const last = run.deviations.at(-1);
  const observing = run.rows[run.cursor]?.result === 'pending';
  return <div className="transport" data-status={status} data-round={run.round} data-completed={run.completed}>
    <div className="progress">
      <strong>{done ? t('Demo complete', '演示完成') : status === 'difference' ? t('Response differs', '响应有差异') :
        status === 'timeout' ? t('Wait timed out', '等待超时') : status === 'paused' ? t('Paused', '已暂停') :
          guided ? t('Guided', '引导演示') : t('Playing', '自动播放')} · {current}/{flow.steps.length}</strong>
      <time>{(run.now / 1000).toFixed(1)} s</time>
    </div>
    {(run.loop || run.round > 1) && <p>{t('Round ', '第 ')}{run.round}{t(' · Completed ', ' 轮 · 累计完成 ')}{run.completed}</p>}
    {done && <p className="totals">{t('Matched ', '相符 ')}{stats.pass} · {t('Differences ', '差异 ')}{stats.difference}
      {' · '}{t('Timeouts ', '超时 ')}{stats.timeout}</p>}
    {guided && !done && run.current && <p className="next-action">
      {observing ? t('Observing · ', '观察中 · ') :
        last?.step === run.current.id ? t('Off sequence. Try ', '操作顺序有偏差，请尝试') : t('Next · ', '下一步 · ')}
      {run.current.name[copy.language]}</p>}
    <div className="transport-controls">
      {(status === 'running' || status === 'interval') && <button onClick={() => change(r => r.pause())}>
        {t('Pause', '暂停')}</button>}
      {status === 'paused' && <button className="primary" onClick={() => change(r => r.resume())}>
        {t('Resume', '继续')}</button>}
      {status === 'difference' && <>
        <button className="primary" onClick={() => change(r => r.retry())}>{t('Retry step', '重试本步')}</button>
        <button onClick={() => change(r => r.continueAfterDifference())}>{t('Keep and continue', '保留差异继续')}</button>
      </>}
      {status === 'timeout' && <>
        <button onClick={() => change(r => r.waitAgain())}>{t('Wait again', '重新等待')}</button>
        <button onClick={() => change(r => r.skip())}>{t('Skip step', '跳过此步')}</button>
      </>}
      {(done || status === 'difference') && stats.difference > 0 && <button onClick={review}>
        {t('View differences', '查看差异')}</button>}
      {!guided && !done && <button onClick={() => change(r => r.takeOver())}>{t('Take manual control', '手动接管')}</button>}
      <button onClick={() => start(guided)}>{t('Restart', '重新开始')}</button>
      <button onClick={() => change(r => r.takeOver())}>{t('Exit', '退出')}</button>
    </div>
  </div>;
}

export function Demonstrations(props: Props) {
  const { app, copy, expand, selected, choose, show, setShow, start, suggested, loop, onLoop } = props;
  const { run, engine } = app;
  const { flows } = engine.order;
  const { t, language } = copy;
  const active = run.status !== 'free';
  const flow = selected ? byId(flows, selected) : null;
  const index = active ? run.failedStep ?? Math.min(run.cursor, (run.flow?.steps.length ?? 1) - 1) : -1;
  const steps = useRef<HTMLOListElement>(null);
  const pendingFocus = useRef(false);
  function focusDifference() {
    const item = steps.current?.querySelector<HTMLElement>('.step[data-result="difference"]');
    item?.focus({ preventScroll: true });
    item?.querySelector('.prediction[data-result]:not([data-result="matched"])')?.scrollIntoView({ block: 'nearest' });
  }
  function review() {
    if (steps.current) focusDifference();
    else {
      pendingFocus.current = true;
      setShow('flows');
    }
  }
  useEffect(() => {
    if (!steps.current) return;
    if (pendingFocus.current) {
      pendingFocus.current = false;
      focusDifference();
      return;
    }
    const item = steps.current.children[index] as HTMLElement | undefined;
    if (item) steps.current.scrollTop = item.offsetTop - 4;
    else steps.current.scrollTop = 0;
  }, [index, selected, show, run.status]);
  const preset = t('Preset demonstrations', '预设演示');
  const log = t('Activity log', '操作与响应');
  return <section className="card demonstrations">
    <div className="tabs">
      {flows.length > 0 && <button aria-pressed={show === 'flows'} onClick={() => setShow('flows')}>{preset}</button>}
      <button aria-pressed={show === 'log'} onClick={() => setShow('log')}>{log}</button>
      {expand}
    </div>
    {active && !app.fault && <PlaybackBar app={app} copy={copy} start={start} review={review} />}
    {show === 'log' || !flow ? <Activity key={run.generation} app={app} copy={copy} /> : <>
      <div className="preview">
        <div className="pick-flow">
          <select data-word={flow.id+'#name'} value={selected ?? ''} disabled={active} aria-label={t('Choose a demonstration', '选择演示流程')}
            onChange={e => choose(e.target.value)}>
            {flows.map(f => <option key={f.id} value={f.id}>{f.name[language]}</option>)}
          </select>
          {(!active || run.mode === 'auto') && <button aria-pressed={loop} onClick={onLoop}>
            <Icon name="loop" />{t('Loop', '循环')}</button>}
        </div>
        {!active && <>
          <InitialSummary flow={flow} copy={copy} />
          {suggested && suggested !== selected && <button className="recommend" onClick={() => choose(suggested)}>
            {t('Try · ', '推荐 · ')}{byId(flows, suggested).name[language]}</button>}
          <p className="warning"><Icon name="reset" />{t('Starting resets the vehicle and log.', '启动将重置车辆状态和操作记录。')}</p>
          <div className="start-actions">
            <button onClick={() => start(true)}><Icon name="guide" />{t('Start guided demo', '开始引导演示')}</button>
            <button className="primary" onClick={() => start(false)}><Icon name="play" />{t('Play demo', '自动播放')}</button>
          </div>
        </>}
      </div>
      <ol className="step-list scroll" ref={steps}>
        {flow.steps.map((step, i) => {
          const row = active ? run.rows[i] : undefined;
          const timing = step.timing;
          return <li key={step.id} className="step" data-word={step.id+'#name'} tabIndex={-1} data-result={row?.result}
            aria-current={i === index && run.status !== 'done' ? 'step' : undefined}>
            <span className="number">{row?.result === 'pass' ? '✓' : i + 1}</span><div>
              <strong>{step.name[language]}</strong>
              {(!active || run.mode !== 'guided') && <small>
                {timing.kind === 'delay' ? t('Auto delay ', '自动间隔 ') + copy.duration(timing.ms) :
                  t('Wait limit ', '等待上限 ') + copy.duration(timing.limitMs) +
                  (timing.stableMs ? t(' · Hold ', ' · 持续 ') + copy.duration(timing.stableMs) : '')}
              </small>}
              {row?.result === 'timeout' && <p data-word={step.id+'#timeout'}>{copy.caption(step.id,'timeout') && copy.caption(step.id,'timeout')+' · '}
                {t('Timed out. Action skipped.', '等待超时，未执行。')}</p>}
              <Results step={step} row={row} copy={copy} />
            </div>
          </li>;
        })}
      </ol>
    </>}
  </section>;
}
