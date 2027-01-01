import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { editCase, makeCase, validateProject, validationNotes, validationTargets, type CheckCase, type StudioProject,
  type TargetResult, type ValidationItem, type ValidationReport, type ValidationTarget } from '@cv/project';
import type { Edit } from '../InitialPanel';
import { contains } from '../flows/FlowPanel';
import { CaseEditor, CaseSheet } from './Cases';
import { Badge, Detail, Targets, type Jump } from './Results';
import './validation.css';

type Props={p:StudioProject;apply:Edit;version:number;selected:string;select:(id:string)=>void;pending:boolean;jump:Jump};
type Tab='流程结果'|'关键规则'|'独立用例';
const tabs:Tab[]=['流程结果','关键规则','独立用例'];

function locate(p:StudioProject,id:string) {
  return p.verification.cases.find(c=>c.id===id || contains(c.sequence,id));
}

// Version and component identity guard the asynchronous digest work. A
// result for a previous edit must never overwrite the current order.
function useChecks(p:StudioProject,apply:Edit) {
  const [report,show]=useState<ValidationReport>();
  const [working,set]=useState(false);
  const [error,fail]=useState('');
  const token=useRef(0);
  const current=report?.project===p?report:undefined;
  async function run(selection?:'all'|string[]) {
    const version=++token.current;
    set(true);fail('');
    try {
      const r=await validateProject(p,selection);
      if(version!==token.current) return;
      show(r);
      if(selection && r.project!==p) apply(()=>r.project);
    } catch(e) {
      if(version===token.current) fail(String(e).slice(0,360));
    } finally {if(version===token.current) set(false);}
  }
  useLayoutEffect(()=>{
    if(!current) void run();
    return ()=>{token.current++;};
  },[p]);
  return {current,working,error,run};
}

function Notes({report}:{report:ValidationReport}) {
  const [open,expand]=useState(false);
  return <details onToggle={e=>expand(e.currentTarget.open)}>
    <summary>本地复现摘要</summary>
    <p>用同一工程，按列表序号、步骤和毫秒时刻复验。摘要仅列状态与异常位置，复制前请先核对。不会自动上传。</p>
    {open && <textarea aria-label="复现摘要" readOnly rows={6}
      onFocus={e=>e.target.select()} value={JSON.stringify(validationNotes(report),null,2)}/>}
  </details>;
}

function Results({p,rows,pick,active,title}:{p:StudioProject;rows:ValidationItem[];pick:(id:string)=>void;
  active:string|undefined;title:string}) {
  const selected=new Set(p.scenarios.selected);
  return <aside className="panel">
    <div className="section-title"><h2>{title} · {rows.length}</h2></div>
    <div className="choice-list">
      {rows.map((r,i)=><button key={r.owner} onClick={()=>pick(r.owner)} aria-pressed={r.owner===active} data-testid="validation-row">
        <span>{i+1} · {r.flow.name.zh}</span>
        <small>{r.target?'仅工程':selected.has(r.owner)?'已选流程':'未选流程'} · {r.flow.steps.length} 步</small>
        <Badge status={r.status}/>
      </button>)}
    </div>
  </aside>;
}

export function ValidationPanel({p,apply,jump,selected,select,pending,version}:Props) {
  const initial=locate(p,selected)?'独立用例':p.scenarios.flows.length?'流程结果':'关键规则';
  const [tab,switchTab]=useState<Tab>(initial);
  const [draft,start]=useState<CheckCase>();
  const [error,fail]=useState('');
  const {current,working,error:failure,run}=useChecks(p,apply);
  const problem=failure||current?.error;
  const fallback=useMemo(()=>{
    try {
      const targets:TargetResult[]=validationTargets(p).map(t=>({...t,status:'untested',cases:[]}));
      return targets;
    } catch {return [];}
  },[p]);
  const targets=current?.targets??fallback;
  const selectedCase=locate(p,selected)??p.verification.cases[0];
  const flowRows=current?.flows??[];
  const caseRows=current?.cases??[];
  const flow=flowRows.find(r=>contains(r.flow,selected))??flowRows[0];
  const item=tab==='独立用例'?caseRows.find(r=>r.owner===selectedCase?.id):flow;
  const target=targets.find(t=>t.key===item?.target);
  const disabled=working||pending;
  function edit(id:string) {select(id);switchTab('独立用例');}
  function save(value:CheckCase) {
    const q=editCase(p,value);
    apply(()=>q);
    edit(value.id);
    fail('');
  }
  function create(target?:ValidationTarget) {
    if(!target) {fail('当前没有待验证的目标分支。');return;}
    start(makeCase(p,target.goal));
  }
  const selectedFlows=new Set(p.scenarios.selected);
  const delivery=flowRows.filter(r=>selectedFlows.has(r.owner));
  const counts=flowRows.reduce((a,r)=>{
    if(r.status==='stale'||r.status==='blocked'||!r.record) {a.open++;return a;}
    if(r.status==='pass') a.pass++;
    a.steps+=r.record.rows.length;
    for(const row of r.record.rows) {
      if(row.result==='difference') a.diff++;
      if(row.result==='uncovered') a.uncovered++;
      if(row.result==='timeout') a.timeout++;
    }
    return a;
  },{pass:0,steps:0,diff:0,uncovered:0,timeout:0,open:0});
  return <div className="validation">
    <section className="panel">
      <div className="section-title">
        <h2>独立验证</h2>
        <div className="row">
          <button className="primary" onClick={()=>void run('all')} disabled={disabled}>全部批验</button>
          <button onClick={()=>create(targets[0])} disabled={!targets.length||disabled}>新建独立用例</button>
        </div>
      </div>
      <div className="pane-body">
        <div className="row">
          {tabs.map(t=><button key={t} className="validation-tab" aria-pressed={t===tab} onClick={()=>switchTab(t)}>{t}</button>)}
          {working && <span role="status">逐条核对输入与结果…</span>}
        </div>
        {pending && <small>请先应用或清除其他页面的输入。</small>}
        {current && !pending && <div className="row verification-summary" data-testid="validation-summary"
          data-run={flowRows[0]?.record?.at} data-steps={counts.steps} data-targets={targets.length}>
          <span>{delivery.length?'已选演示流程 '+delivery.filter(r=>r.status==='pass').length+' / '+delivery.length+' 通过':'演示流程 · 不适用'}</span>
          {!!flowRows.length && <span>全部流程 {counts.pass} / {flowRows.length} 通过</span>}
          {!!flowRows.length && <span>差异 {counts.diff} 步 · 超时未执行 {counts.timeout} 步 · 未覆盖 {counts.uncovered} 步 · 未测或过期 {counts.open} 条</span>}
          <strong className={'chip '+(current.covered?'okay':'warning')}>{!targets.length&&!caseRows.length?'无关键分支':
            current.covered?'关键规则已覆盖':'关键规则缺证 · 阻断'}</strong>
          <small>每条从独立初态运行。车辆或规则变更需全部复验，单条预期变更仅影响该条。</small>
        </div>}
        {current && !pending && <Notes report={current}/>}
        {(problem||error) && <div role="alert" className="order-issue">{problem||error}
          {!problem?.includes('超出工程容量') && <button onClick={()=>jump(selected,'source')}>检查来源和引用</button>}</div>}
      </div>
    </section>
    {tab==='关键规则' && <Targets targets={targets} disabled={disabled} start={create} jump={jump} edit={edit}/>}
    {tab==='流程结果' && (flow?<div className="authoring-panes">
      <Results p={p} rows={flowRows} pick={select} title="全部流程" active={flow.owner}/>
      <section className="panel">
        <div className="section-title"><h2>逐项结果</h2>
          <button disabled={disabled} onClick={()=>void run([flow.owner])}>验证此流程</button>
        </div>
        <Detail item={flow} p={p} target={undefined} jump={jump} edit={edit}/>
      </section>
    </div>:!working && <p className="panel pane-body">当前没有可显示的流程。独立用例无需演示流程。</p>)}
    {tab==='独立用例' && (selectedCase?<div className="authoring-panes">
      {current?<Results p={p} rows={caseRows} pick={select} title="工程侧用例" active={selectedCase.id}/>:
        <aside className="panel pane-body">{p.verification.cases.map(c=>
          <button key={c.id} onClick={()=>select(c.id)}>{c.sequence.name.zh}</button>)}</aside>}
      <div className="validation case-editor flow-work">
        <section className="panel">
          <div className="section-title"><h2>分支验证</h2>
            <button className="primary" disabled={disabled} onClick={()=>void run([selectedCase.id])}>验证此用例</button>
          </div>
          {item && <Detail item={item} p={p} target={target} jump={jump} edit={edit}/>}
        </section>
        <CaseEditor key={version+selectedCase.id} {...{p,targets,selected,apply,save}}
          current={selectedCase} pending={pending||working} sources={id=>jump(id,'source')}/>
      </div>
    </div>:<section className="panel pane-body">
      <h2>尚无独立用例</h2><p>在关键规则中选择分支，编排指令并独立填写预期。</p>
      <button onClick={()=>switchTab('关键规则')}>查看缺失证据</button>
    </section>)}
    {draft && <CaseSheet creating initial={draft} {...{p,targets,save}} close={()=>start(undefined)}/>}
  </div>;
}
