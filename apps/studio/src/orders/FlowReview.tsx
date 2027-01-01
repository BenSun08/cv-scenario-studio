import { useState } from 'react';
import { byId, type DemoFlow, type Observation } from '@cv/core';
import { reviewFlow, type StudioProject } from '@cv/project';

type Result=ReturnType<typeof reviewFlow>;
export const reasons={matched:'符合',early:'提前',late:'延后',missing:'缺少响应',extra:'多余响应',order:'顺序不符',timeout:'超时'};
export const outcomes={pass:'符合',difference:'响应差异',timeout:'等待超时',pending:'未结束',uncovered:'未覆盖'};

export function summary(test:Observation,actual:number|null) {
  if (test.kind==='state') return actual?'已满足':'未满足';
  const expected=test.kind==='duration'?test.ms+' ± '+test.tolerance+' ms':
    test.kind==='sequence'?test.targets.length+' 项依次发生':(test.kind==='silent'?0:test.count)+' 次';
  const value=actual===null?'未取得':actual+(test.kind==='duration'?' ms':test.kind==='sequence'?' 项':' 次');
  return '预期 '+expected+' · 实际 '+value;
}

export function Report({flow,result}:{flow:DemoFlow;result:Result}) {
  const events=new Map(result.trace.events.map(e=>[e.id,e]));
  const complete=result.rows.length===flow.steps.length && result.rows.every(r=>r.result==='pass');
  return <div data-testid="flow-result">
    <strong className={'chip '+(complete?'okay':'warning')}>{complete?'本次符合':'需复核'} · {result.trace.now} ms</strong>
    <ol>
      {result.rows.map(row=>{
        const step=byId(flow.steps,row.step);
        return <li key={row.step} data-result={row.result}>
          <strong>{step.name.zh} · {outcomes[row.result]}</strong>
          {row.checks.map(c=>{
            const check=byId(step.checks,c.id);
            return <p key={c.id} data-reason={c.reason}>
              {check.name.zh} · {summary(check.expect,c.actual)} · {reasons[c.reason]}
              {!!c.evidence.length && <small>依据 {c.evidence.map(id=>'#'+id+' @ '+events.get(id)?.at+' ms').join(' → ')}</small>}
            </p>;
          })}
        </li>;
      })}
    </ol>
    <small>本次结果仅供核对，不修改独立预期、译文或工程核实记录。</small>
  </div>;
}

export function FlowReview({p,pending}:{p:StudioProject;pending:boolean}) {
  const selected=new Set(p.scenarios.selected);
  const flows=p.scenarios.flows.filter(f=>selected.has(f.id));
  const [id,choose]=useState(()=>flows.find(f=>p.studio.recheck?.includes(f.id))?.id ?? flows[0]?.id);
  const [outcome,set]=useState<Result|string>();
  const flow=flows.find(f=>f.id===id);
  if (!flow) return null;
  function run(id:string) {
    try { set(reviewFlow(p,id)); }
    catch(e) { set(e instanceof Error?e.message:'无法复验，请核对工程'); }
  }
  return <section className="panel flow-review" aria-label="复验关联流程">
    <div className="row">
      <label>复验流程<select aria-label="复验流程" value={flow.id} onChange={e=>{choose(e.target.value);set(undefined);}}>
        {flows.map(f=><option key={f.id} value={f.id}>{f.name.zh}</option>)}
      </select></label>
      <span>{p.studio.recheck?.includes(flow.id)?'变更后待复验':'已选流程'}</span>
      <button disabled={pending} onClick={()=>run(flow.id)}>复验当前流程</button>
      <small>从流程初态开始，与右侧反馈和当前试演相互独立。</small>
    </div>
    {typeof outcome==='string'?<p role="alert" className="order-issue">{outcome}</p>:
      outcome && !pending && <Report flow={flow} result={outcome}/>}
  </section>;
}
