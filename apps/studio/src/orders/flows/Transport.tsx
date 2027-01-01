import { useEffect, useReducer, useState } from 'react';
import type { DemoFlow } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import { liveState, sequenceOrder, type StudioProject } from '@cv/project';
import { Choice } from '../Fields';
import { Report } from '../FlowReview';
import { PowerState } from '../LiveDoors';

type Action = 'start'|'step'|'event'|'fast'|'retry'|'continue'|'skip'|'wait'|'order'|number;
const states={free:'订单已复位',running:'就绪',timeout:'等待超时 · 未执行',done:'本轮结束',difference:'响应差异',
  paused:'已暂停',interval:'轮间等待'};

export function useTransport(source:()=>ReturnType<typeof sequenceOrder>,id:string|DemoFlow) {
  const [run,show]=useState<DemoRun>();
  const [speed,rate]=useState('1');
  const [playing,play]=useState(false);
  const [error,fail]=useState('');
  const [,refresh]=useReducer(n=>n+1,0);
  function act(key:Action) {
    play(false);
    try {
      const current=key==='order'?new DemoRun(source()):
        key==='start'||!run?.flow?new DemoRun(source(),id):run;
      if (typeof key==='number') current.restoreBefore(key);
      if (key==='step') current.singleStep();
      if (key==='event' && Number.isFinite(current.next)) current.advance(current.next);
      if (key==='fast') current.advance(Number.MAX_SAFE_INTEGER);
      if (key==='retry') current.retry();
      if (key==='skip') current.skip();
      if (key==='wait') current.waitAgain();
      if (key==='continue') current.continueAfterDifference();
      show(current); fail(''); refresh();
    } catch(e) {fail(String(e).slice(0,300));show(undefined);}
  }
  useEffect(()=>{
    if (!playing || !run) return;
    const start=performance.now(), base=run.now;
    const timer=window.setInterval(()=>{
      try {
        run.advance(base+Math.floor((performance.now()-start)*Number(speed)));
        if (run.status!=='running') play(false);
        refresh();
      } catch(e) {play(false);fail(String(e));show(undefined);}
    },50);
    return ()=>window.clearInterval(timer);
  },[playing,run,speed]);

  return {run,act,playing,play,speed,rate,error};
}

export function Transport({p,controls,disabled,internal}:{p:StudioProject;controls:ReturnType<typeof useTransport>;disabled:boolean;internal?:boolean}) {
  const {run,act,playing,play,speed,rate,error}=controls;
  const stopped=!!run?.flow && run.status!=='running';
  return <div className="pane-body flow-transport">
    <div className="row">
      <button className="primary" disabled={disabled} onClick={()=>act('start')}>{run?.flow?'从头复验':internal?'试跑用例':'开始流程'}</button>
      <button disabled={disabled||stopped} onClick={()=>act('step')}>单步</button>
      <button disabled={disabled||stopped} onClick={()=>act('event')}>下一事件</button>
      <button disabled={disabled||stopped} onClick={()=>act('fast')}>快速验证</button>
      <Choice label="倍速" value={speed} options={{1:'1×',2:'2×',4:'4×',8:'8×'}} set={rate}/>
      <button disabled={disabled||run?.status!=='running'} onClick={()=>play(!playing)}>{playing?'暂停推进':'自动推进'}</button>
      <button disabled={disabled} onClick={()=>act('order')}>复位订单</button>
    </div>
    {error && <p className="order-issue" role="alert">{error}</p>}
    {run && !disabled && <>
      <div className="row">
        <strong data-testid="transport-status">{playing?'播放中':states[run.status]} · {run.now} ms · 第 {run.engine.attempt} 次尝试</strong>
        {run.status==='difference' && <><button onClick={()=>act('retry')}>重试第 {run.failedStep!+1} 步</button>
          <button onClick={()=>act('continue')}>保留差异继续</button></>}
        {run.status==='timeout' && <><button onClick={()=>act('wait')}>重新等待</button>
          <button onClick={()=>act('skip')}>跳过此步</button></>}
      </div>
      <PowerState p={p} state={liveState(run.engine)}/>
    </>}
  </div>;
}

export function Attempts({run}:{run:DemoRun}) {
  const flow=run.flow;
  if (!flow) return null;
  return <div className="flow-review pane-body">
    <h2>逐项结果 · 尝试 {run.engine.attempt}</h2>
    {!!run.rows.length && <Report flow={flow} result={{rows:run.rows,trace:run.engine.trace(),timeouts:run.timeouts}}/>}
    {run.timeouts.map((t,i)=><p key={i}>{t.at} ms · {flow.steps.find(s=>s.id===t.step)?.name.zh} 等待超时，未执行</p>)}
    {run.history.map(h=><details key={h.attempt}>
      <summary>对照旧尝试 {h.attempt} · {h.trace.now} ms</summary>
      <Report flow={flow} result={{rows:h.state.rows,trace:h.trace,timeouts:h.state.timeouts}}/>
    </details>)}
  </div>;
}
