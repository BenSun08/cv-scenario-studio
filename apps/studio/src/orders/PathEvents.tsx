import { useState } from 'react';
import type { Observable, VehicleEvent } from '@cv/core';
import type { Replay, StudioProject, TrialPath } from '@cv/project';
import { branchNames, conditionName } from './DecisionTable';
import { objectName } from './labels';
import { intents } from './RuleFields';
import { requestMode, describeLights } from './RequestPanel';

export const eventNames:Record<Observable,string> = {
  pressed:'按下',switched:'开关',sensor:'防夹',power:'电源',manual:'手动操作',cleared:'清除请求',
  accepted:'已受理',pending:'等待许可',expired:'记忆届满',repeat:'重复请求',released:'已解除',rejected:'受阻',
  retime:'重计时',demand:'新增灯光需求',withdraw:'撤回灯光需求',on:'亮起',off:'熄灭',ring:'开始鸣响',
  quiet:'停止鸣响',opening:'开始开门',opened:'全开',closing:'开始关门',closed:'全关',stopped:'停位',
  timer:'启动关门计时',cancel:'取消计时',takeover:'接管',protection:'保护重开',backlight:'背光',held:'保持变更',
  rule:'规则',intent:'提出意图',refresh:'刷新记忆',queued:'排队',ignored:'忽略重响',resumed:'恢复',
};
const reasons = new Map(Object.entries({power:'断电',sensor:'防夹',permission:'缺少许可',held:'保持中',rule:'规则拒绝'}));
export const reasonName = (p:StudioProject,key:string)=>reasons.get(key) ?? objectName(p,key.replace(/^switch:/,''));
const words = new Map(Object.entries({...branchNames,manual:'手动',inside:'车内',outside:'车外',clear:'清除',rule:'规则',
  opening:'开门中',closing:'关门中',opened:'全开',open:'打开',elapsed:'到时',executed:'动作已执行',
  power:'断电',permission:'许可不足',wait:'等待',restore:'恢复'}));

export function eventValue(p:StudioProject,e:Pick<VehicleEvent,'kind'|'value'>) {
  const {value:v,kind:k}=e;
  if (v===null) return '';
  if (typeof v==='boolean') return k==='manual'?(v?'开门':'关门'):v?'开启':'关闭';
  if (typeof v==='number') {
    if (k==='stopped') return (v*100).toFixed(1)+'%';
    return String(v)+(['timer','cancel','expired','retime','refresh','ring'].includes(k)?' ms':'');
  }
  if (k==='pending' || k==='rejected' || k==='held')
    return v?v.split(',').map(id=>reasonName(p,id)).join('、'):'已解除';
  if (k==='intent') {
    const [op,id]=v.split(':');
    return intents[op as keyof typeof intents]+' · '+objectName(p,id!);
  }
  if (['demand','withdraw','accepted','repeat'].includes(k)) return objectName(p,v);
  return words.get(v) ?? v;
}

export function fact(p:StudioProject,e:Pick<VehicleEvent,'subject'|'kind'|'value'>) {
  const who = e.kind==='power'||e.kind==='cleared'?'整车':objectName(p,e.subject);
  return [eventNames[e.kind],who,eventValue(p,e)].filter(Boolean).join(' · ');
}

function Pages({total,offset,change}:{total:number;offset:number;change:(n:number)=>void}) {
  if (total<=50) return null;
  return <div className="row">
    <button disabled={!offset} onClick={()=>change(offset-50)}>上一页</button>
    {offset+1}–{Math.min(total,offset+50)} / {total}
    <button disabled={total<=offset+50} onClick={()=>change(offset+50)}>下一页</button>
  </div>;
}

export function Comparison({p,other,run}:{p:StudioProject;other:StudioProject|undefined;run:Replay}) {
  const [offset,change] = useState(0);
  if (!run.comparison || !other) return <small>{run.unavailable}</small>;
  const {differences,reference}=run.comparison;
  const show = (p:StudioProject,e?:VehicleEvent) => e ? e.at+' ms · '+fact(p,e) : '—';
  return <details data-testid="path-comparison" className="reference-intro">
    <summary>{differences.length?differences.length+' 项事件差异':'事件一致'} · 参考修订 {other.manifest.revision}</summary>
    <p>当前 {run.current.sim.events.length} 项，参考 {reference.sim.events.length} 项。用同一初态和输入，按事件顺序逐一比较时间、对象、值及原因。插入事件会使后续行错位。</p>
    {!!differences.length && <><Pages total={differences.length} offset={offset} change={change}/>
      <div className="matrix-scroll logic-table"><table className="policy-matrix">
        <thead><tr><th>序号</th><th>当前</th><th>参考</th></tr></thead>
        <tbody>{differences.slice(offset,offset+50).map(({left,right})=>
          <tr key={left?.id??right!.id}><td>{left?.id??right!.id}</td><td>{show(p,left)}</td><td>{show(other,right)}</td></tr>)}</tbody>
      </table></div></>}
  </details>;
}

export function PathEvents({p,path,edit,timer}:{
  p:StudioProject;path:TrialPath;edit:(id:string)=>void;timer:(id:string)=>void;
}) {
  const events = path.sim.events;
  const [offset,change] = useState(()=>Math.max(0,Math.floor((events.length-1)/50)*50));
  const visits = new Map(path.visits.map(v=>[v.event,v]));
  if (!events.length) return <p>还没有事件。在左侧输入一个操作。</p>;
  return <div data-testid="path-events">
    <Pages total={events.length} offset={offset} change={change}/>
    <ol className="event-log">{events.slice(offset,offset+50).map(e=>{
      const visit = visits.get(e.id);
      const group = p.rules.groups.find(g=>g.id===e.subject ||
        (e.kind==='demand'||e.kind==='retime') && g.lights.some(l=>l.id===e.subject));
      const rule = visit && p.rules.logic.find(r=>r.id===visit.rule);
      return <li key={e.id} data-kind={e.kind} data-at={e.at}>
        <div className="event-time">{e.at} ms<small>#{e.id}</small></div>
        <div>
          <strong>{fact(p,e)}</strong>
          {!!e.parents.length && <small>来自 {e.parents.map(id=>'#'+id).join('、')}</small>}
          {rule && visit && <>
            <p>优先级 {rule.priority} · 上次{visit.previous?'满足':'不满足'} · {rule.id}:{visit.branch}</p>
            {visit.reads.map(({test,matched},i)=>
              <div key={i}>{conditionName(p,test)} · {matched?'实际满足':'实际不满足'}</div>)}
            {visit.blocked.map(({winner,target,priority})=><p key={target} className="order-issue">
              {objectName(p,target)} 受阻 · {objectName(p,winner)} 以优先级 {priority} 胜出</p>)}
            <button onClick={()=>edit(rule.id)}>调整条件</button>
          </>}
          {group && ['accepted','pending','rejected','repeat'].includes(e.kind) &&
            <small>{requestMode(p,group)} · {describeLights(p,group)}</small>}
          {group && (e.kind==='demand'||e.kind==='retime'||e.kind==='ring') &&
            <button onClick={()=>edit(group.id)}>调整反馈</button>}
          {e.kind==='timer' && <button onClick={()=>timer(e.subject)}>调整计时</button>}
        </div>
      </li>;
    })}</ol>
  </div>;
}
