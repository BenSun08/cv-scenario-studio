import type { DemoFlow, DemoStep } from '@cv/core';
import type { StudioProject } from '@cv/project';
import type { DemoRun } from '@cv/scenario';
import { fact } from '../PathEvents';
import { commandName, when } from './ActionFields';
import { outcomes } from '../FlowReview';

export function Timeline({p,flow,run,edit,restore}:{
  p:StudioProject;flow:DemoFlow;run:DemoRun|undefined;edit:(step:DemoStep)=>void;restore:(i:number)=>void;
}) {
  let base:number|undefined=0;
  const rows=flow.steps.map((step,i)=>{
    const row=run?.rows[i];
    const executed=row && row.result!=='timeout' && row.result!=='uncovered';
    const t=step.timing;
    const planned:number|undefined=base!==undefined && t.kind==='delay'?base+t.ms:undefined;
    const start=base;
    const at=executed?row.at:planned;
    base=row?.result==='timeout'?undefined:at;
    const windows=step.checks.map(c=>({id:c.id,title:c.name.zh,within:c.expect.within,
      verdict:row?.checks.find(v=>v.id===c.id)}));
    return {step,i,row,executed,planned,start,at,windows};
  });
  const max=rows.reduce((limit,r)=>Math.max(limit,r.at??0,r.row?.at??0,r.at===undefined?0:
    r.windows.reduce((end,w)=>Math.max(end,r.at!+w.within),0)),Math.max(run?.now??0,1));
  const pos=(at:number)=>100*at/max+'%';
  const events=run?.engine.events??[];
  return <section className="flow-axis pane-body" aria-label="F2 时间轴">
    <div className="row">
      <span>蓝线 · 操作</span><span>斜纹 · 等待</span><span>浅绿 · 观察上限</span><span>深绿 · 实际观察</span>
    </div>
    <div className="axis-scale"><span>0 ms</span><span>{Math.round(max/2)} ms</span><span>{max} ms</span></div>
    {rows.map(({step,i,row,executed,planned,start,at,windows})=>
      <div className="axis-item" key={step.id} data-testid="time-row">
        <div className="row">
          <strong className="grow">{i+1} · {step.name.zh} · {commandName(p,step.command)}</strong>
          <button onClick={()=>edit(step)}>调整时机 {i+1}</button>
          <button disabled={!executed || run?.mode!=='auto'} onClick={()=>restore(i)}>恢复到第 {i+1} 步前</button>
        </div>
        <span>{when(p,step.timing)} · {planned===undefined?'计划时刻待定':'计划 '+planned+' ms'}
          {executed?' · 实际 '+row!.at+' ms':row?' · '+outcomes[row.result]:' · 未执行'}</span>
        <div className="axis-track">
          {step.timing.kind==='wait' && start!==undefined && run && run.now>=start &&
            <i className="wait" style={{left:pos(start),width:pos(Math.max(0,(row?.at??run.now)-start))}}/>}
          {at!==undefined && <i className="action" style={{left:pos(at)}}/>}
        </div>
        {windows.map(w=><div key={w.id}>
          <small>{w.title} · {at===undefined?'观察 '+w.within+' ms':at+'–'+(at+w.within)+' ms'}
            {w.verdict && ' · 实际结束 '+w.verdict.at+' ms'}</small>
          <div className="axis-track">
            {at!==undefined && <>
              <i className="window" style={{left:pos(at),width:pos(w.within)}}/>
              {executed && <i className="elapsed" style={{left:pos(at),width:pos((w.verdict?.at??run!.now)-at)}}/>}
            </>}
          </div>
        </div>)}
      </div>)}
    <details open><summary>实际事件 · {events.length}</summary>
      {!events.length && <small>运行后显示实际发生的事件。</small>}
      <ol className="event-log">{events.map(e=><li key={e.id} data-kind={e.kind}>
        <span className="event-time">{e.at} ms</span><span>#{e.id} · {fact(p,e)}</span>
      </li>)}</ol>
    </details>
  </section>;
}
