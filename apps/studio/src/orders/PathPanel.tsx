import { useState } from 'react';
import type { Initial } from '@cv/core';
import { replayPath, type ReferenceCopy, type Replay, type StudioProject, type TrialStep } from '@cv/project';
import type { Edit } from './InitialPanel';
import { objectName } from './labels';
import { LiveDoors } from './LiveDoors';
import { PowerSheet } from './PowerSheet';
import { Comparison, PathEvents } from './PathEvents';
import { PathInputs, stepName } from './PathInputs';
import { RequestSheet } from './RequestPanel';
import { RuleSheet } from './RuleSheet';

type Props = {active:boolean;doors:boolean;showDoors:(v:boolean)=>void;configure:(id:string)=>void;
  p:StudioProject;version:number;reference:ReferenceCopy;selected:string;select:(id:string)=>void;
  pending:boolean;apply:Edit;matrix:(door:string)=>void;sources:()=>void};
type Session = {initial:Initial;steps:TrialStep[];version:number;run:Replay;serial:number};

function describe(p:StudioProject,s:Initial) {
  const names = (ids:string[])=>ids.map(id=>objectName(p,id)).join('、')||'无';
  return [s.power?'上电':'断电','开启开关 '+names(s.on),'全开门 '+names(s.open),'阻挡 '+names(s.obstructed)].join(' · ');
}

export function PathPanel({active,doors,showDoors,configure,p,version,reference,selected,select,pending,apply,matrix,sources}:Props) {
  const [session,save] = useState<Session>();
  const [failure,fail] = useState('');
  const [power,showPower] = useState(false);
  const [editor,edit] = useState<string>();
  if (!active) return null;
  const live = session && version===session.version && !pending ? session : undefined;
  const current = live?.run.current;
  const group = p.rules.groups.find(g=>g.id===editor);
  const props = {p,select,apply,close:()=>edit(undefined)};
  function run(initial:Initial,steps:TrialStep[]) {
    try {
      const result = replayPath(p,initial,steps,reference.project);
      save({version,initial,steps,run:result,serial:(session?.serial??0)+1});
      fail('');
    } catch (e) {fail(String(e).slice(0,275));}
  }
  return <div className="authoring-panes">
    <aside className="panel">
      <div className="section-title"><h2>W3 · 输入与时间</h2></div>
      <div className="pane-body">
        <button disabled={pending} onClick={()=>run(structuredClone(p.order.initial),[])}>
          {session?'重置为订单初态':'以订单初态开始'}</button>
        <small>{session?'本次初态':'订单初态'} · {describe(p,session?.initial??p.order.initial)}</small>
        {pending && <p className="order-issue">请先处理未应用的输入。</p>}
        {failure && <div className="order-issue" role="alert">未执行 · {failure}
          <button onClick={sources}>核实来源</button></div>}
        {live && current && <PathInputs p={p} selected={selected} sim={current.sim}
          append={step=>run(live.initial,[...live.steps,step])}/>}
        {session && <>
          <button disabled={pending} onClick={()=>run(session.initial,session.steps)}>从同一初态重放</button>
          <button disabled={pending || !session.steps.length} onClick={()=>run(session.initial,session.steps.slice(0,-1))}>撤回最后一步</button>
          <details><summary>输入记录 · {session.steps.length} 步</summary>
            {session.steps.map((step,i)=><p key={i}>{step.at} ms · {stepName(p,step)}</p>)}</details>
        </>}
      </div>
    </aside>
    <section className="panel">
      <div className="section-title"><div className="row">
        <button aria-pressed={!doors} onClick={()=>showDoors(false)}>L3 实际路径</button>
        <button aria-pressed={doors} onClick={()=>showDoors(true)}>G3 实时门控</button></div>
        {current && <strong>{current.sim.now} ms · {current.sim.events.length} 项事件</strong>}</div>
      <div className="pane-body">
        {!session && <p>从订单初态开始，选择按钮、开关或车门操作。输入记录仅用于本次试演。</p>}
        {session && !live && <p className="order-issue" data-testid="stale-path">
          旧路径已失效。核实修改后，从同一初态重放或重置为订单初态。</p>}
        {live && current && <>
          <div className="row">
            <strong>{current.sim.next===undefined?'等待下一次输入':'下一定时事件 '+current.sim.next+' ms'}</strong>
            <small>当前亮灯 · {current.sim.channels.map(id=>objectName(p,id)).join('、')||'无'}</small>
          </div>
          {reference.reason && <small>{reference.reason}</small>}
          <Comparison key={'c'+live.serial} p={p} other={reference.project} run={live.run}/>
          {doors?<LiveDoors p={p} path={current} power={()=>showPower(true)} configure={configure}/>:
            <PathEvents key={live.serial} p={p} path={current} edit={edit} timer={matrix}/>}
        </>}
      </div>
    </section>
    {power && <PowerSheet p={p} apply={apply} close={()=>showPower(false)}/>}
    {editor && group && <RequestSheet {...props} group={group}/>}
    {editor && !group && <RuleSheet {...props} id={editor}/>}
  </div>;
}
