import { useState } from 'react';
import type { StudioProject, TargetResult, ValidationItem, ValidationTarget } from '@cv/project';
import { commandName, when } from '../flows/ActionFields';
import { expectationName } from '../flows/Expectations';
import { outcomes, reasons, summary } from '../FlowReview';
import { fact } from '../PathEvents';
import { objectName } from '../labels';

export type Jump=(id:string,where:'step'|'device'|'rule'|'text'|'source')=>void;
const states={
  untested:'未验证',blocked:'未测 · 需修复',pass:'通过',difference:'有差异',timeout:'等待超时',
  missed:'未命中目标',missing:'缺少用例',stale:'已过期',
};
export function Badge({status}:{status:TargetResult['status']}) {
  return <span data-status={status} className={'chip '+(status==='pass'?'okay':status==='untested'?'':'warning')}>
    {states[status]}</span>;
}

export function Targets({targets,start,jump,edit,disabled}:{
  targets:TargetResult[];disabled:boolean;start:(t:ValidationTarget)=>void;jump:Jump;edit:(id:string)=>void;
}) {
  const [filter,set]=useState('');
  const [limit,more]=useState(40);
  const rows=targets.filter(t=>!filter || (filter==='open'?t.status!=='pass':t.status===filter));
  return <section className="panel">
    <div className="section-title">
      <h2>关键规则 · {targets.filter(t=>t.status==='pass').length} / {targets.length} 已证</h2>
      <select aria-label="筛选分支" value={filter} onChange={e=>{set(e.target.value);more(40);}}>
        <option value="">全部分支</option><option value="open">仍需验证</option>
        {Object.entries(states).map(([key,value])=><option key={key} value={key}>{value}</option>)}
      </select>
    </div>
    <div className="pane-body">
      <p className="muted">即使不交付流程，也要逐项命中目标并通过人工预期。缺证、超时和过期均需复验。</p>
      {!rows.length && <p>当前范围没有待列出的分支。</p>}
      {rows.slice(0,limit).map(t=><article data-testid="branch-row" key={t.key} className="validation-line row">
        <Badge status={t.status}/>
        <div className="grow"><strong>{t.label}</strong>
          <small>{t.revision?'规则版本 '+t.revision+' · ':''}{t.cases.length} 条用例</small></div>
        <button onClick={()=>jump(t.device,'rule')}>定位规则</button>
        {t.cases.map((id,i)=><button key={id} onClick={()=>edit(id)}>查看用例 {i+1}</button>)}
        <button disabled={disabled} onClick={()=>start(t)}>新建用例</button>
      </article>)}
      {rows.length>limit && <button onClick={()=>more(limit+40)}>更多分支 · 还有 {rows.length-limit} 项</button>}
    </div>
  </section>;
}

type DetailProps={p:StudioProject;item:ValidationItem;target:ValidationTarget|undefined;jump:Jump;edit:(id:string)=>void};
export function Detail({p,item,target,jump,edit}:DetailProps) {
  const {record,status,flow,error}=item;
  const sequence=record?.sequence??flow;
  const events=new Map(record?.events.map(e=>[e.id,e]));
  const current=new Set(flow.steps.map(s=>s.id));
  const stale=status==='stale';
  return <div className="pane-body result-detail" data-testid="run-details">
    <div className="row">
      <strong className="grow">{flow.name.zh} · {sequence.steps.length} 步</strong>
      <Badge status={status}/>
      {item.target && <button onClick={()=>edit(item.owner)}>编辑用例</button>}
      {target && <button onClick={()=>jump(target.device,'rule')}>定位规则</button>}
    </div>
    {target && <p>目标 · {target.label}</p>}
    {error && <p className="order-issue">{error}</p>}
    {record && <details>
      <summary>{stale?'旧记录，仅供对照':'验证版本与依据'} · {record.elapsed} ms</summary>
      <small>记录时间 {record.at} · {record.engine} · {record.verifier}</small>
      <small>工程快照 {record.snapshot}</small>
      <small>车辆与规则版本 {record.vehicle}</small><small>用例或流程版本 {record.program}</small>
      {record.target && <small>分支标识 {record.target}</small>}
    </details>}
    {record?.target && <div className="witness" data-testid="branch-evidence">
      <strong>{stale?'旧证据 · ':''}{record.witness.length?'命中依据':'没有命中证据'}</strong>
      {record.witness.map(e=><p key={e.id}>#{e.id} · {e.at} ms · {fact(p,e)}</p>)}
    </div>}
    {stale && <strong className="order-issue">以下为旧版本的步骤与结论，不能作为当前证据。</strong>}
    {sequence.steps.map((s,i)=>{
      const row=record?.rows[i];
      const command=s.command;
      const missing=row?.result==='timeout'||row?.result==='uncovered';
      const active=current.has(s.id);
      return <article key={s.id} className="validation-line" data-testid="result-step" data-result={row?.result}>
        <div className="row">
          <strong className="grow">{i+1} · {s.name.zh} · {commandName(p,command)}</strong>
          <span>{row?outcomes[row.result]:'未测'}</span>
        </div>
        <small>{when(p,s.timing)}
          {missing?(row?.result==='timeout'?' · '+row.at+' ms 超时，操作未执行':' · 上一步骤超时，本步未覆盖'):
            row?' · '+row.at+' ms '+(row.command?'已执行':'开始观察'):''}</small>
        {s.checks.map(c=>{
          const v=row?.checks.find(r=>r.id===c.id);
          return <div className="validation-check" key={c.id}>
            <div>{c.name.zh} · {expectationName(p,c.expect)} · 观察 {c.expect.within} ms</div>
            {v?<><div data-reason={v.reason}>{summary(c.expect,v.actual)} · {reasons[v.reason]} · {v.at} ms</div>
              {v.evidence.map(id=>{
                const e=events.get(id);
                return e && <small key={id}>#{id} · {e.at} ms · {fact(p,e)}</small>;
              })}</>:<small>{missing?'未执行，未取得实际值':'未测'}</small>}
          </div>;
        })}
        <div className="row">
          {active && <button onClick={()=>item.target?edit(s.id):jump(s.id,'step')}>定位步骤 {i+1}</button>}
          {command && 'id' in command && <button onClick={()=>jump(command.id,'device')}>设备 · {objectName(p,command.id)}</button>}
          {!item.target && active && <button onClick={()=>jump(s.id,'text')}>文案 {i+1}</button>}
          {record?.events.filter(e=>e.step===s.id&&e.kind==='rule').map(e=>
            <button key={e.id} onClick={()=>jump(e.subject,'rule')}>规则 · {fact(p,e)}</button>)}
        </div>
      </article>;
    })}
  </div>;
}
