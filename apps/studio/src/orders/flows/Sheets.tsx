import { useState } from 'react';
import type { DemoFlow, DemoStep } from '@cv/core';
import type { StudioProject } from '@cv/project';
import { Quantity, Toggle, toggleKey } from '../Fields';
import { Sheet } from '../OrderControls';
import { ActionFields, Names, StartFields, TimingFields } from './ActionFields';
import { Expectations } from './Expectations';

export type Commit = (next:DemoFlow,from?:DemoFlow|DemoStep)=>void;
export type SheetProps = {p:StudioProject;flow:DemoFlow;commit:Commit;close:()=>void};

export function FlowFields({p,flow,change,internal=false}:{p:StudioProject;flow:DemoFlow;change:Commit;internal?:boolean}) {
  return <>
    <Names title={internal?'用例名称':'流程名称'} value={flow.name} change={name=>change({...flow,name})}
      locked={!!p.translations.entries.find(t=>t.owner===flow.id)?.override}/>
    {!internal && <><Quantity label="循环间隔（毫秒）" value={flow.intervalMs} set={intervalMs=>change({...flow,intervalMs})}/>
    <small>循环默认关闭。选择流程不改变订单，开始时才恢复以下独立初态。</small></>}
    <StartFields p={p} value={flow.initial} change={initial=>change({...flow,initial})}/>
    <fieldset className="flow-start"><legend>关联场景 · 可选多个</legend>
      {[...p.scenarios.scenes,...(p.studio.inactiveScenes??[]).filter(s=>flow.related.includes(s.id))].map(s=>
        <Toggle key={s.id} label={s.id+' · '+s.name.zh+(p.scenarios.scenes.includes(s)?'':'（已停用）')}
          checked={flow.related.includes(s.id)} set={on=>change({...flow,related:toggleKey(flow.related,s.id,on)})}/>)}
    </fieldset>
  </>;
}

export function FlowSheet({p,flow,commit,close}:SheetProps) {
  const [draft,edit]=useState(flow);
  const [error,fail]=useState('');
  return <Sheet title="流程设置" onClose={close}>
    <FlowFields p={p} flow={draft} change={edit}/>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="sheet-actions row">
      <button onClick={close}>取消</button>
      <button className="primary" onClick={()=>{try {commit(draft);} catch(e){fail(String(e));}}}>应用流程</button>
    </div>
  </Sheet>;
}

export function StepSheet({p,flow,step,commit,close,timing}:SheetProps & {step:DemoStep;timing:boolean}) {
  const [draft,edit]=useState(step);
  const [error,fail]=useState('');
  const at=flow.steps.findIndex(s=>s.id===step.id);
  const patch=(next:Partial<DemoStep>)=>edit({...draft,...next});
  function apply() {
    const steps=[...flow.steps];
    steps[at<0?steps.length:at]=draft;
    try {commit({...flow,steps});} catch(e) {fail(String(e));}
  }
  return <Sheet title={timing?'调整时间轴':at<0?'添加步骤':'编辑步骤 '+(at+1)} onClose={close}>
    {!timing && <>
      <Names title="步骤说明" value={draft.name} change={name=>patch({name})}
        locked={!!p.translations.entries.find(t=>t.owner===draft.id)?.override}/>
      <ActionFields p={p} cmd={draft.command} change={command=>patch({command})}/>
    </>}
    <TimingFields p={p} t={draft.timing} change={timing=>patch({timing})}/>
    {timing ? <p>调整将同步到步骤列表。后续执行和观察时刻可能改变，人工预期保持原值。</p> :
      <Expectations p={p} checks={draft.checks} earlier={flow.steps.slice(0,at<0?flow.steps.length:at)}
        set={checks=>patch({checks})}/>}
    {error && <p className="order-issue" role="alert">{error}</p>}
    <div className="sheet-actions row">
      <button onClick={close}>取消</button>
      <button className="primary" onClick={apply}>{timing?'应用时机':'应用步骤'}</button>
    </div>
  </Sheet>;
}
