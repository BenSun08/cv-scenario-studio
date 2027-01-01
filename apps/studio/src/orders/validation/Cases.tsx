import { useState } from 'react';
import { copyCase, goalOf, makeCase, removeCase, targetKey,
  type CheckCase, type StudioProject, type ValidationTarget } from '@cv/project';
import type { Edit } from '../InitialPanel';
import { Sheet } from '../OrderControls';
import { SequenceEditor, type Editing } from '../flows/FlowPanel';
import { FlowFields, StepSheet, type Commit } from '../flows/Sheets';

type Props={p:StudioProject;targets:ValidationTarget[];save:(c:CheckCase)=>void;close:()=>void};

export function CaseSheet({p,targets,save,close,initial,creating=false}:Props & {initial:CheckCase;creating?:boolean}) {
  const [flow,edit]=useState(initial.sequence);
  const [key,bind]=useState(targetKey(goalOf(initial)));
  const [error,fail]=useState('');
  const [source,change]=useState('');
  const target=targets.find(t=>t.key===key);
  function submit() {
    try {
      if(!target) throw Error('请选择当前可验证的分支');
      save({id:initial.id,...target.goal,sequence:flow});
      close();
    } catch(e){fail(String(e));}
  }
  return <Sheet title={creating?'新建独立用例':'用例设置'} onClose={close}>
    <label>目标分支
      <select aria-label="目标分支" value={key} onChange={e=>bind(e.target.value)}>
        {!target && <option value={key}>原目标已失效，请重新选择</option>}
        {targets.map(t=><option key={t.key} value={t.key}>{t.label}</option>)}
      </select>
    </label>
    {creating && <label>引用已有操作
      <select aria-label="引用已有操作" value={source} onChange={e=>{
        const ref=p.scenarios.flows.find(f=>f.id===e.target.value);
        change(e.target.value);
        const base=ref?makeCase(p,goalOf(initial),ref).sequence:initial.sequence;
        edit({...base,name:flow.name});
      }}>
        <option value="">空白用例</option>
        {p.scenarios.flows.map(f=><option value={f.id} key={f.id}>{f.name.zh}</option>)}
      </select>
      <small>复制初态、时机和操作。逐步填写独立预期，原演示流程保持不变。</small>
    </label>}
    <FlowFields p={p} flow={flow} change={edit} internal/>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="sheet-actions row">
      <button onClick={close}>取消</button>
      <button className="primary" onClick={submit}>{creating?'建立用例':'应用用例'}</button>
    </div>
  </Sheet>;
}

export function CaseEditor({p,targets,save,current,apply,selected,pending,sources}:Omit<Props,'close'> & {
  current:CheckCase;apply:Edit;selected:string;pending:boolean;sources:(id:string)=>void;
}) {
  const [editing,edit]=useState<Editing>();
  const [timeline,switchView]=useState(false);
  const close=()=>edit(undefined);
  const commit:Commit=next=>{
    const nextCase=next.id===current.sequence.id?{...current,sequence:next}:{...copyCase(current),sequence:next};
    save(nextCase);
    close();
  };
  const flow=current.sequence;
  return <>
    <SequenceEditor internal key={flow.id} {...{p,selected,flow,commit,timeline,switchView,pending,sources}}
      editing={edit} remove={()=>apply(()=>removeCase(p,current.id))}/>
    {editing?.mode==='settings' && <CaseSheet {...{p,targets,save,close}} initial={current}/>}
    {editing && 'step' in editing && <StepSheet {...{p,flow,commit,close}} step={editing.step} timing={editing.mode==='time'}/>}
  </>;
}
