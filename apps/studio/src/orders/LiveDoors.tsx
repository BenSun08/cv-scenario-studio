import { useState } from 'react';
import { liveState, relatedDoors, type StudioProject, type TrialPath, type TrialState } from '@cv/project';
import { sourceLabel } from './DelayPanel';
import { conditions, modeName } from './DoorPanel';
import { Choice } from './Fields';
import { objectName } from './labels';
import { reasonName } from './PathEvents';
import { powerSummary } from './PowerSheet';
import { motions, optionsFor } from './RuleFields';

const left = (remaining:number|null,frozen:boolean)=>remaining===null?'':(frozen?'冻结 ':'剩余 ')+remaining+' ms';
const percent = (position:number)=>(position*100).toFixed(1)+'%';
type StateProps = {p:StudioProject;state:TrialState};

function Requests({p,state}:StateProps) {
  return <div className="live-labels">
    {!state.requests.length && <small>无活动或暂存请求</small>}
    {state.requests.map(r=><div key={r.group}>
      <strong>{objectName(p,r.group)}</strong> · {r.pending?r.paused?'等待新指令':'等待许可':'已受理'}
      {' · '}{left(r.remaining,r.frozen)||(r.pending?'保留到取消':'按请求条件清除')}
      {!!r.missing.length && <small>缺少条件 · {r.missing.map(id=>reasonName(p,id)).join('、')}</small>}
    </div>)}
    {state.lamps.map((l,i)=><small key={i}>{objectName(p,l.group)} → {objectName(p,l.channel)} ·
      {left(l.remaining,l.frozen)||'随请求'}</small>)}
  </div>;
}

export function PowerState({p,state}:StateProps) {
  const names = (ids:string[])=>ids.map(key=>objectName(p,key)).join('、')||'无';
  return <div className="field-block">
    <strong>{state.power?'有电':'断电'} · {state.at} ms</strong>
    <small>开启开关 · {names(state.switches)}</small>
    {state.doors.map(d=><small key={d.id}>{objectName(p,d.id)} · {motions[d.phase]} {percent(d.position)}
      {' '}{left(d.remaining,d.frozen)}</small>)}
    <small>亮灯 · {names(state.channels)}　蜂鸣 · {state.ringing?'响':'静'}</small>
    <Requests p={p} state={state}/>
  </div>;
}

export function LiveDoors({p,path,power,configure}:{
  p:StudioProject;path:TrialPath;power:()=>void;configure:(id:string)=>void;
}) {
  const [key,select] = useState(p.vehicle.id as string);
  const state=liveState(path.sim);
  const selected=relatedDoors(p,key);
  const options = {[p.vehicle.id]:'电源与全部车门',
    ...optionsFor(p,[...p.devices.switches,...p.devices.sensors].map(d=>d.id))};
  const change = path.powerChange;
  return <>
    <div className="control-fields">
      <Choice label="按条件查看门组" options={options} value={key} set={select}/>
      <div className="row">
        <span className={'chip'+(state.power?'':' warning')}>{state.power?'已上电':'车辆未上电'}</span>
        <button onClick={power}>断电保持</button>
      </div>
    </div>
    <div className="live-labels">
      {p.devices.switches.map(s=><small key={s.id}>{s.name.zh} · {state.switches.includes(s.id)?'开':'关'}</small>)}
    </div>
    {key!==p.vehicle.id && !!selected.length && <small>包括门控策略、规则及请求可能影响的门。实际执行以事件回放为准。</small>}
    {!selected.length && <p>当前条件未关联车门。</p>}
    <div className="live-doors">
      {state.doors.filter(d=>selected.includes(d.id)).map(d=>{
        const config=path.sim.order.doors.find(r=>r.id===d.id)!;
        const policy=d.source && config[d.source];
        return <article key={d.id} className="field-block" data-testid={'live-'+d.id}>
          <div className="row"><strong>{objectName(p,d.id)} · {motions[d.phase]}</strong>
            <span>{percent(d.position)}</span></div>
          <meter min={0} max={1} value={d.position} aria-label={objectName(p,d.id)+'开度'}/>
          <span>控制来源 · {d.source?sourceLabel[d.source]:'无'}</span>
          <small>最近操作 · {d.last?sourceLabel[d.last]:'无'}</small>
          {policy && <>
            <small>{modeName(policy)} · {policy.close?'设定 '+policy.close.ms+' ms':'手动关闭'}</small>
            <small>开门许可 · {conditions(p,policy.requires)}</small>
            {policy.close && <small>关门条件 · {conditions(p,policy.close.requires)}</small>}
          </>}
          <span>{left(d.remaining,d.frozen)||'无关门倒计时'}</span>
          <small>防夹 · {!config.sensor?'未配':d.sensor?'阻挡':'畅通'}{d.protected?' · 保护重开':''}</small>
          <div data-testid="holds" className={d.holds.length?'order-issue':''}>
            保持 · {d.holds.map(id=>reasonName(p,id)).join('、')||'无'}</div>
          <button onClick={()=>configure(d.id)}>调整{objectName(p,d.id)}策略</button>
        </article>;
      })}
    </div>
    <div data-testid="live-requests"><h3>请求与反馈</h3><Requests p={p} state={state}/></div>
    {key===p.vehicle.id && <>
      <h3>断电与恢复</h3>
      <small>未覆盖对象清除请求与反馈，开关复位。门停在原位，保留防夹，等待新操作。</small>
      {p.rules.retention.map(r=><div key={r.id} className="policy-summary">{powerSummary(p,r.value)}</div>)}
      {change && <div data-testid="last-power">
        <p>最近一次{change.after.power?'再上电':'断电'} · 输入前 / 输入后</p>
        <div className="live-doors"><PowerState p={p} state={change.before}/><PowerState p={p} state={change.after}/></div>
      </div>}
    </>}
  </>;
}
