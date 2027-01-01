import { useEffect, useRef, useState } from 'react';
import type { DemoFlow, DemoStep } from '@cv/core';
import { copySequence, copyStep, editSequence, moveStep, newSequence, removeSequence, sequenceOrder, type StudioProject } from '@cv/project';
import type { Edit } from '../InitialPanel';
import { outcomes } from '../FlowReview';
import { objectName } from '../labels';
import { commandName, keyFor, when } from './ActionFields';
import { expectationName } from './Expectations';
import { Recorder } from './Recorder';
import { FlowSheet, StepSheet, type Commit } from './Sheets';
import { Timeline } from './Timeline';
import { Attempts, Transport, useTransport } from './Transport';
import './flows.css';

export type FlowProps = {
  wording?:(target:string,preview?:boolean)=>void;
  p:StudioProject;version:number;selected:string;select:(id:string)=>void;apply:Edit;pending:boolean;sources:(id:string)=>void;
};
export type Editing = {mode:'record'|'settings';flow:DemoFlow}|{mode:'step'|'time';flow:DemoFlow;step:DemoStep};
const needsChecks=(f:DemoFlow)=>!f.steps.length || f.steps.some(s=>!s.checks.length);
export function contains(f:DemoFlow,id:string) {
  return f.id===id || f.steps.some(s=>s.id===id || s.checks.some(c=>c.id===id));
}
function blankStep(p:StudioProject,n:number):DemoStep {
  const id=p.scenarios.scenes[0]?.buttons[0];
  return {id:keyFor('step'),name:{zh:'步骤 '+n,en:'Step '+n},timing:{kind:'delay',ms:0},
    command:id?{kind:'press',id}:null,checks:[]};
}

type SequenceProps=Pick<FlowProps,'p'|'pending'|'sources'|'wording'> & {
  internal?:boolean;selected?:string;
  flow:DemoFlow;editing:(v:Editing)=>void;commit:Commit;remove:()=>void;timeline:boolean;switchView:(v:boolean)=>void;
};
export function SequenceEditor({p,flow,wording,editing,commit,remove,timeline,switchView,sources,pending,internal=false,selected}:SequenceProps) {
  const controls=useTransport(()=>sequenceOrder(p,internal?'':flow.id),internal?flow:flow.id);
  const pointed=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!timeline) pointed.current?.scrollIntoView({block:'center'});
  },[selected,timeline]);
  const [warning,warn]=useState('');
  const drag=useRef<number|undefined>(undefined);
  const steps=flow.steps;
  const gaps=p.sources.pending.filter(g=>contains(flow,g.owner));
  function change(next:DemoFlow,from?:DemoFlow|DemoStep) {
    try {commit(next,from);} catch(e) {warn(String(e));}
  }
  function move(i:number,j:number) {
    if (i!==j) change(moveStep(flow,i,j));
  }
  const run=pending?undefined:controls.run;
  return <section className="panel">
    <div className="section-title">
      <div className="grow"><h2>{flow.name.zh}</h2><small>{flow.name.en} · {steps.length} 步 · {internal?'独立用例，仅工程侧可见':'循环间隔 '+flow.intervalMs+' ms'}</small></div>
      {wording && <button onClick={()=>wording(flow.id)}>流程文案</button>}
      <button onClick={()=>editing({mode:'settings',flow})}>{internal?'用例设置':'流程设置'}</button>
      <button onClick={()=>change(copySequence(flow),flow)}>{internal?'复制用例':'复制流程'}</button>
      <button onClick={()=>{if (window.confirm(internal?'删除此独立用例和验证记录？可撤销。':'删除此流程及全部步骤？可撤销。')) remove();}}>{internal?'删除用例':'删除流程'}</button>
    </div>
    <div className="flow-meta pane-body">
      <div>场景 · {flow.related.map(id=>objectName(p,id)).join('、')||'未关联'}</div>
      <div>初态 · {flow.initial.power?'有电':'断电'} · 开关 {flow.initial.on.map(id=>objectName(p,id)).join('、')||'全关'}
        {' · 开门 '}{flow.initial.open.map(id=>objectName(p,id)).join('、')||'无'}
        {' · 防夹 '}{flow.initial.obstructed.map(id=>objectName(p,id)).join('、')||'无'}</div>
      {gaps.map(g=><button className="order-issue" key={g.owner+g.field} onClick={()=>sources(g.owner)}>
        {objectName(p,g.owner)} · 目标失效，重新关联</button>)}
      {warning && <p role="alert" className="order-issue">{warning}</p>}
      {pending && <p className="order-issue">请先应用或清除其他页面的输入。</p>}
      {needsChecks(flow) && <p className="order-issue">草稿 · 补齐每一步的独立预期后才能验证。</p>}
    </div>
    {internal && <small className="case-help">试跑仅看步骤。请用“验证此用例”记录实际分支命中与结果。</small>}
    <Transport p={p} internal={internal} controls={controls} disabled={pending||needsChecks(flow)||!!gaps.length}/>
    <div className="section-title">
      <div className="row">
        <button aria-pressed={!timeline} onClick={()=>switchView(false)}>F1 步骤列表</button>
        <button aria-pressed={timeline} onClick={()=>switchView(true)}>F2 时间轴</button>
      </div>
      <button onClick={()=>editing({mode:'step',flow,step:blankStep(p,steps.length+1)})}>添加步骤</button>
    </div>
    {timeline?<Timeline p={p} flow={flow} run={run} edit={step=>editing({mode:'time',flow,step})} restore={controls.act}/>:
      <div className="flow-steps">
        <p className="muted">拖动步骤或用上下移排序。位置改变会影响后续操作时刻与观察区间，请从头复验。</p>
        {steps.map((step,i)=>{
          const result=run?.rows[i];
          const active=step.id===selected||step.checks.some(c=>c.id===selected);
          return <article key={step.id} draggable data-testid="step-row" aria-current={active?'step':undefined} ref={active?pointed:undefined}
            onDragStart={e=>{e.dataTransfer.setData('text/plain',String(i));drag.current=i;}}
            onDragOver={e=>e.preventDefault()} onDragEnd={()=>{drag.current=undefined;}}
            onDrop={e=>{e.preventDefault();if(drag.current!==undefined) move(drag.current,i);drag.current=undefined;}}>
            <span className="flow-number" title="拖动排序">{String(i+1).padStart(2,'0')}</span>
            <div>
              <div className="row"><strong className="grow">{step.name.zh} · {commandName(p,step.command)}</strong>
                <span className={'chip '+(result?.result==='pass'?'okay':result||!step.checks.length?'warning':'')}>
                  {result?outcomes[result.result]:step.checks.length?'未测':'缺少预期'}</span>
              </div>
              <p>{when(p,step.timing)}</p>
              {step.checks.map(c=><p key={c.id}><small>{c.name.zh} · {expectationName(p,c.expect)} · 观察 {c.expect.within} ms</small></p>)}
              <div className="row">
                <button onClick={()=>editing({mode:'step',flow,step})}>编辑步骤 {i+1}</button>
                {wording && <>
                  <button onClick={()=>wording(step.id)}>步骤文案 {i+1}</button>
                  <button disabled={pending||needsChecks(flow)} onClick={()=>wording(step.id,true)}>客户预览 {i+1}</button>
                </>}
                <button onClick={()=>change({...flow,steps:[...steps.slice(0,i+1),copyStep(step),...steps.slice(i+1)]},step)}>复制步骤 {i+1}</button>
                <button aria-label={'上移步骤 '+(i+1)} disabled={!i} onClick={()=>move(i,i-1)}>上移</button>
                <button aria-label={'下移步骤 '+(i+1)} disabled={i===steps.length-1} onClick={()=>move(i,i+1)}>下移</button>
                <button aria-label={'删除步骤 '+(i+1)} onClick={()=>change({...flow,steps:steps.filter(s=>s.id!==step.id)})}>删除</button>
              </div>
            </div>
          </article>;
        })}
      </div>}
    {run && <Attempts run={run}/>}
  </section>;
}

export function FlowPanel({p,version,wording,selected,select,apply,pending,sources}:FlowProps) {
  const [editing,edit]=useState<Editing>();
  const [timeline,switchView]=useState(false);
  const flows=p.scenarios.flows;
  const flow=flows.find(f=>contains(f,selected))??flows[0];
  const commit:Commit=(next,from)=>{
    const project=editSequence(p,next,from);
    apply(()=>project);
    select(next.id);
    edit(undefined);
  };
  const close=()=>edit(undefined);
  return <div className="authoring-panes flow-work">
    <aside className="panel">
      <div className="section-title"><h2>演示流程 · {flows.length}</h2></div>
      <div className="pane-body">
        <button className="primary" disabled={pending} onClick={()=>edit({mode:'record',flow:newSequence(p)})}>F3 录制新流程</button>
        <button onClick={()=>edit({mode:'settings',flow:newSequence(p)})}>新建空白流程</button>
        <small>录制与手动编排共用步骤。选择流程只看配置，不影响订单或试演。</small>
      </div>
      <div className="choice-list">
        {flows.map((f,i)=><button key={f.id} aria-pressed={flow===f} onClick={()=>select(f.id)}>
          {i+1} · {p.translations.entries.find(t=>t.owner===f.id)?.override?.zh??f.name.zh}
          <small>{f.steps.length} 步 · {needsChecks(f)?'待补齐':f.related.join('、')||'独立场景'}</small>
        </button>)}
      </div>
    </aside>
    {flow?<SequenceEditor selected={selected} key={version+flow.id} {...(wording?{wording}:{})} {...{p,flow,commit,timeline,switchView,pending,sources}}
      editing={edit} remove={()=>apply(()=>removeSequence(p,flow.id))}/>:
      <section className="panel pane-body flow-empty"><h2>从一次操作开始</h2>
        <p>录下按键、条件切换和门动作，再填写预期。也可以直接编排步骤。</p>
        <p>没有演示流程时仍可试演自由操作，工程侧用例单独维护。</p>
      </section>}
    {editing && (editing.mode==='record'?<Recorder {...{p,commit,close}} flow={editing.flow}/>:
      'step' in editing?<StepSheet {...{p,commit,close}} flow={editing.flow} step={editing.step} timing={editing.mode==='time'}/>:
        <FlowSheet {...{p,commit,close}} flow={editing.flow}/>)}
  </div>;
}
