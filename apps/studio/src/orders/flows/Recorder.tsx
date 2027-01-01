import { useEffect, useRef, useState } from 'react';
import { Simulation, type Customer, type Operation } from '@cv/core';
import { captureActions, sequenceTiming } from '@cv/scenario';
import { recordedSequence, sequenceOrder } from '@cv/project';
import { Choice, Quantity } from '../Fields';
import { Sheet } from '../OrderControls';
import { fact } from '../PathEvents';
import { objectName } from '../labels';
import { motions } from '../RuleFields';
import { ActionFields, commandName, when } from './ActionFields';
import { FlowFields, type SheetProps } from './Sheets';

type Capture=ReturnType<typeof captureActions>;
type State={order:Customer;trace:Capture;mode:'manual'|'live'|'paused'|'finished'};
export function Recorder({p,flow,commit,close}:SheetProps) {
  const [draft,change]=useState(flow);
  const [state,show]=useState<State>();
  const [cmd,choose]=useState<Operation|null>(p.devices.buttons[0]?{kind:'press',id:p.devices.buttons[0].id}:null);
  const [ms,set]=useState(800);
  const [error,fail]=useState('');
  const [suggestions,accept]=useState<number[]>([]);
  const [scene,pick]=useState('');
  const [language,switchLanguage]=useState<'zh'|'en'>('zh');
  const origin=useRef(0);
  const live=state?.mode==='live';
  const finished=state?.mode==='finished';
  const active=live||state?.mode==='manual';

  function start(mode:'manual'|'live') {
    try {
      const order=new Simulation(sequenceOrder(p)).order;
      const trace=captureActions(order,draft.initial,[],0);
      origin.current=performance.now();
      show({order,trace,mode});
      fail('');
    } catch(e) {fail(String(e).slice(0,300));}
  }
  function update(command?:Operation,delta=0,mode=state?.mode) {
    if (!state || !mode) return;
    try {
      const at=live?Math.max(state.trace.now,Math.floor(performance.now()-origin.current)):state.trace.now+delta;
      const inputs=command?[...state.trace.commands,{at,action:command}]:state.trace.commands;
      const trace=captureActions(state.order,draft.initial,inputs,at);
      if (mode==='live' && !live) origin.current=performance.now()-at;
      show({...state,trace,mode});
      fail('');
    } catch(e) {show({...state,mode:'paused'});fail(String(e));}
  }
  useEffect(()=>{
    if (!live) return;
    const timer=window.setTimeout(()=>update(),100);
    function hidden() {if (document.hidden) update(undefined,0,'paused');}
    document.addEventListener('visibilitychange',hidden);
    return ()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',hidden);};
  },[state]);

  function finish() {
    if (!state || !finished) return;
    try {
      const result=recordedSequence(draft,state.trace);
      for (const i of suggestions) {
        const timing=sequenceTiming(state.trace,i);
        if (timing) result.steps[i]!.timing=timing;
      }
      commit(result);
    } catch(e) {fail(String(e));}
  }

  return <Sheet title="F3 · 录制新流程" onClose={close}>
    {!state ? <>
      <small>始终录入独立草稿。只记录业务操作、对象和间隔，实际响应不写入预期。</small>
      <FlowFields p={p} flow={draft} change={change}/>
      <div className="row">
        <button className="primary" onClick={()=>start('manual')}>开始手动录制</button>
        <button onClick={()=>start('live')}>开始实时录制</button>
      </div>
    </>:<>
      <div className="field-block">
        <div className="row"><strong className="grow" data-testid="record-clock">{state.trace.now} ms · {state.trace.commands.length} 次操作</strong>
          {live && <button onClick={()=>update(undefined,0,'paused')}>暂停思考</button>}
          {state.mode==='paused' && <button onClick={()=>update(undefined,0,'live')}>继续录制</button>}
          {!finished && <button disabled={!state.trace.commands.length} onClick={()=>update(undefined,0,'finished')}>结束录制</button>}
        </div>
        <div className="row">{state.trace.final.gates.map(d=><span key={d.id}>{objectName(p,d.id)} · {motions[d.phase]}</span>)}</div>
        <small>{state.trace.final.power?'有电':'断电'} · 亮灯 {state.trace.final.channels.map(id=>objectName(p,id)).join('、')||'无'}
          {' · '}开关 {state.trace.final.switches.map(id=>objectName(p,id)).join('、')||'无'}</small>
      </div>
      {!finished && <>
        {state.mode==='manual' && <div className="row">
          <Quantity label="推进时间（毫秒）" value={ms} set={set}/>
          <button disabled={!Number.isSafeInteger(ms)||ms<1||ms>3600000} onClick={()=>update(undefined,ms)}>推进时间</button>
          <small>手动计时，停下来思考不计入间隔。</small>
        </div>}
        <div className="control-fields">
          <Choice label="查看场景" options={{'':'全部场景',...Object.fromEntries(p.scenarios.scenes.map(s=>[s.id,s.name[language]]))}}
            value={scene} set={pick}/>
          <Choice label="录制界面语言" value={language} options={{zh:'简体中文',en:'English'}} set={switchLanguage}/>
        </div>
        <div className="row">
          {state.order.buttons.filter(b=>state.order.scenes.some(s=>(!scene||scene===s.id)&&s.buttons.includes(b.id))).map(b=>
            <button key={b.id} disabled={!active} onClick={()=>update({kind:'press',id:b.id})}>{b.name[language]}</button>)}
        </div>
        <ActionFields p={p} cmd={cmd} change={choose} record/>
        <button className="primary" disabled={!cmd||!active} onClick={()=>cmd&&update(cmd)}>记录操作</button>
      </>}
      <section className="field-block">
        <strong>本次操作 · {state.trace.commands.length}</strong>
        {state.trace.commands.map((c,i)=>{
          const proposal=finished && sequenceTiming(state.trace,i);
          return <div key={c.id}>
            {c.at} ms · {commandName(p,c.action)}
            {proposal && <div className="reference-intro">
              <p>建议改为{when(p,proposal)}。固定间隔为 {c.at-(state.trace.commands[i-1]?.at??0)} ms。</p>
              <button aria-pressed={suggestions.includes(i)} onClick={()=>accept(suggestions.includes(i)?
                suggestions.filter(n=>n!==i):[...suggestions,i])}>
                {suggestions.includes(i)?'恢复固定间隔':'确认改为持续关闭 '+proposal.stableMs+' ms'}</button>
            </div>}
          </div>;
        })}
      </section>
      <details><summary>实际事件 · 仅供参考（{state.trace.events.length}）</summary>
        {state.trace.events.map(e=><p key={e.id}>{e.at} ms · {fact(p,e)}</p>)}
      </details>
      {finished && <p>回到步骤列表后，请逐步填写独立预期。未确认的建议保留原录制间隔。</p>}
    </>}
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="sheet-actions row"><button onClick={close}>取消录制</button>
      {finished && <button className="primary" onClick={finish}>加入步骤列表</button>}
    </div>
  </Sheet>;
}
