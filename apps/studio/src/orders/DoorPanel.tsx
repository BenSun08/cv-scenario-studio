import { useState } from 'react';
import type { Source } from '@cv/core';
import { deviceRecord, openSources, powerIssues, rebaseSaved, relatedDoors, type DoorSettings, type StudioProject } from '@cv/project';
import { sourceLabel } from './DelayPanel';
import { DoorSheet, removeSensorPlan } from './DoorSheet';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { objectName } from './labels';
import { PowerSheet, powerSummary } from './PowerSheet';

type Props = {p:StudioProject;selected:string;select:(id:string)=>void;apply:Edit;add:(door:string)=>void;
  request:(id:string)=>void;live:()=>void;locked:boolean;sources:(id:string)=>void};
export const modeName = (s:DoorSettings[Source])=>s.close?s.close.requires.length?'C 条件与定时':'B 定时':'A 手动';
export function conditions(p:StudioProject,items:DoorSettings[Source]['requires']) {
  return items.map(x=>objectName(p,x.id)+(x.on?'开':'关')).join('、')||'不限';
}

export function DoorPanel({p,selected,select,apply,add,request,live,locked,sources}:Props) {
  const [sheet,edit] = useState<Source|'motion'>();
  const [power,show] = useState(()=>p.rules.retention.some(t=>t.id===selected));
  const [proposal,prepare] = useState<Proposal>();
  const [error,fail] = useState('');
  const list = p.vehicle.doors;
  // A selected door owns the edit even when its rule moves another door.
  const door = list.find(d=>d.id===selected)?.id ??
    p.rules.policies.find(r=>r.id===selected || r.sensorId===selected)?.door ??
    relatedDoors(p,selected)[0] ?? list[0]?.id;
  const active = p.rules.policies.find(r=>r.door===door);
  const sensor = active?.sensorId && deviceRecord(p,active.sensorId);
  const issues = powerIssues(p);
  function remove() {
    try {prepare(removeSensorPlan(p,door!));fail('');} catch(e){fail(String(e));}
  }
  return <div className="parameters">
    <section className="panel">
      <div className="section-title"><h2>G2 · 关门策略</h2>
        <div className="row"><button onClick={()=>show(true)}>断电保持</button>
          <button className="primary" onClick={live}>G3 实时门控</button></div></div>
      <div className="pane-body">
        <small>选择一格编辑该门。按列比较各门的同一来源。定时从全开且条件满足时开始。</small>
        <div className="matrix-scroll"><table className="policy-matrix strategy-grid">
          <thead><tr><th>门区</th>{openSources.map(s=><th key={s}>{sourceLabel[s]}开门</th>)}</tr></thead>
          <tbody>{list.map(d=>{
            const r=p.rules.policies.find(row=>row.door===d.id);
            const label=objectName(p,d.id);
            const status=r?.sensorId?deviceRecord(p,r.sensorId)?.status:null;
            return <tr key={d.id} data-testid={'strategy-'+d.id}><th>
              <button aria-label={'选择门控 '+label} aria-pressed={d.id===door} onClick={()=>select(d.id)}>{label}</button>
              <small>{status==='present'?'已配防夹':status==='unknown'?'防夹待核实':'未配防夹'}</small>
            </th>
            {r?openSources.map(s=>{
              const v=r[s];
              return <td key={s}><button disabled={locked} aria-label={'编辑 '+label+sourceLabel[s]}
                onClick={()=>{select(d.id);edit(s);}}>
                <strong>{modeName(v)}</strong>
                {v.close && <span>{v.close.ms} ms</span>}
                {!!v.close?.requires.length && <small>关门 · {conditions(p,v.close.requires)}</small>}
                {s==='manual' && !!v.requires.length && <small>原单条件 · {conditions(p,v.requires)}</small>}
                {s!=='manual' && <small>{v.memory==='until-cancel'?'保留到取消':v.memory?'记忆 '+v.memory+' ms':'不记忆'}
                  <br/>许可 · {conditions(p,v.requires)}</small>}
              </button></td>;
            }):<td colSpan={3}>门策略待关联</td>}</tr>;
          })}</tbody>
        </table></div>
        {locked && <p className="order-issue">请先处理未应用的输入，再调整门控。</p>}
        <h3>断电策略 · {p.rules.retention.length} 项覆盖</h3>
        <small>默认清除请求和输出，取消关门计时，门停在原位，保留防夹输入。上电后等待新操作。</small>
        {p.rules.retention.map(r=><div className="policy-summary" key={r.id}>{powerSummary(p,r.value)}</div>)}
        {issues.map(i=><div className="order-issue" key={i}>{i}</div>)}
      </div>
    </section>
    <aside className="panel">
      <div className="section-title"><h2>G1 · {door && objectName(p,door)}</h2></div>
      {active && door ? <div className="pane-body">
        <strong>开门 {active.openingMs} ms · 关门 {active.closingMs} ms</strong>
        <small>开关保持 · {active.holds.map(id=>objectName(p,id)).join('、')||'无'}</small>
        <small>接管 · {active.takeover.map(t=>sourceLabel[t.from]+' → '+sourceLabel[t.to]).join('、')||'保留原来源'}</small>
        <button disabled={locked} onClick={()=>edit('motion')}>编辑运动与防夹</button>
        {sensor && active.sensor?<div className="field-block">
          <strong>防夹 · {[active.sensor.before?'关门前':'',active.sensor.during?'关门中':''].filter(Boolean).join('、')||'未启用'}</strong>
          {sensor.status!=='present' && <button onClick={()=>sources(active.sensorId!)}>核实防夹安装</button>}
          <button disabled={locked} onClick={remove}>取消防夹传感器</button>
        </div>:<button disabled={locked} onClick={()=>add(door)}>添加防夹传感器</button>}
        {error && <div className="order-issue" role="alert">{error}</div>}
        <h3>关联的自助开门请求</h3>
        {p.rules.groups.filter(g=>g.operate?.door===door).map(g=>
          <button key={g.id} onClick={()=>request(g.id)}>{g.name.zh} ↗</button>)}
      </div>:<p>请先核对门区引用。</p>}
    </aside>
    {sheet && door && active && <DoorSheet p={p} door={door} apply={apply} initial={sheet} close={()=>edit(undefined)}/>}
    {power && <PowerSheet p={p} apply={apply} close={()=>show(false)}/>}
    {proposal && <ImpactSheet p={p} proposal={proposal} close={()=>prepare(undefined)}
      accept={()=>{apply(()=>rebaseSaved(proposal.next,p));prepare(undefined);}}/>}
  </div>;
}
