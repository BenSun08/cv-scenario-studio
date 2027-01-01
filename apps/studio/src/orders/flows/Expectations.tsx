import type { DemoStep, EventMatch, Observable, Observation } from '@cv/core';
import { ruleTargets, type StudioProject } from '@cv/project';
import { Choice, Quantity } from '../Fields';
import { objectName } from '../labels';
import { eventNames } from '../PathEvents';
import { ConditionFields, optionsFor } from '../RuleFields';
import { conditionName } from '../DecisionTable';
import { keyFor, Names } from './ActionFields';

type Check = DemoStep['checks'][number];
const kinds = {count:'事件与次数',state:'达到状态',duration:'持续时长',sequence:'发生顺序',silent:'无新增响应'};

function targets(p:StudioProject,event:Observable) {
  const ids=(rows:{id:string}[])=>rows.map(r=>r.id);
  switch(event) {
    case 'pressed':case 'backlight':return ruleTargets(p,'press');
    case 'power':case 'cleared':return ['vehicle'];
    case 'switched':return ruleTargets(p,'switch');
    case 'sensor':return ruleTargets(p,'sensor');
    case 'on':case 'off':return ruleTargets(p,'light');
    case 'rule':case 'intent':return ids(p.rules.logic);
    case 'demand':case 'withdraw':return ids(p.rules.groups.flatMap(g=>g.lights));
    case 'retime':return ids(p.rules.groups.flatMap(g=>g.lights)).concat(ids(p.rules.groups));
    case 'manual':case 'opening':case 'opened':case 'closing':case 'closed':case 'protection':
    case 'cancel':case 'timer':case 'held':case 'takeover':case 'stopped':return ruleTargets(p,'door');
    case 'resumed':case 'rejected':return [...ids(p.rules.groups),...ruleTargets(p,'door'),...ruleTargets(p,'press')];
    default:return ids(p.rules.groups);
  }
}
const first=(p:StudioProject,event:Observable):EventMatch=>({event,id:targets(p,event)[0]??''});
function fresh(p:StudioProject,kind:Observation['kind']):Observation {
  const scope='caused';
  switch(kind) {
    case 'state':return {kind,test:{kind:'power',on:true},within:0};
    case 'duration':return {kind,start:first(p,'on'),end:first(p,'off'),ms:1000,tolerance:0,within:5000,scope};
    case 'count':return {kind,target:first(p,'pressed'),count:1,within:0,scope};
    case 'sequence':return {kind,targets:[first(p,'pressed'),first(p,'accepted')],within:1000,scope};
    case 'silent':return {kind,scope,within:1000};
  }
}
export function expectationName(p:StudioProject,e:Observation) {
  const match=(m:EventMatch)=>objectName(p,m.id)+' '+eventNames[m.event]+(m.value===undefined?'':' ('+String(m.value)+')');
  switch(e.kind) {
    case 'state':return conditionName(p,e.test);
    case 'duration':return match(e.start)+' → '+match(e.end)+' · '+e.ms+' ± '+e.tolerance+' ms';
    case 'count':return match(e.target)+' × '+e.count;
    case 'sequence':return e.targets.map(match).join(' → ');
    case 'silent':return '无新增响应';
  }
}

function Match({p,title,match,change}:{
  p:StudioProject;title:string;match:EventMatch;change:(m:EventMatch)=>void;
}) {
  const {event,id,value}=match;
  const ids=targets(p,event);
  const isButton=event==='accepted'||event==='repeat';
  const refs=isButton || event==='demand'||event==='withdraw' ? ruleTargets(p,isButton?'press':'light') : null;
  const binary=['manual','sensor','power','switched'].includes(event);
  const number=['timer','cancel','ring','retime','refresh','expired','quiet','queued','stopped'].includes(event);
  return <div className="control-fields">
    <Choice label={title+' · 事件'} value={event} options={eventNames} set={key=>change(first(p,key))}/>
    <Choice label={title+' · 对象'} value={id} options={{...(!ids.includes(id)&&{[id]:'请重新选择对象'}),...optionsFor(p,ids)}}
      set={key=>change({...match,id:key})}/>
    {refs ? <Choice label={title+' · 限定来源或通道'} value={String(value??'')}
      options={{'':'不限',...optionsFor(p,refs)}} set={key=>change(key?{id,event,value:key}:{id,event})}/> :
      binary ? <Choice label={title+' · 限定值'} value={String(value??'')} options={{'':'不限',true:'开 / 有',false:'关 / 无'}}
        set={v=>change(v?{id,event,value:v==='true'}:{id,event})}/> :
      event==='rule' ? <Choice label={title+' · 分支'} value={String(value??'')}
        options={{'':'不限',hit:'命中',miss:'未命中',unchanged:'保持满足'}} set={v=>change(v?{id,event,value:v}:{id,event})}/> :
      !['pressed','cleared','ignored','on','off'].includes(event) &&
      <label>{title} · 限定值<input type={number?'number':'text'} maxLength={128} placeholder="不限" value={String(value??'')}
        onChange={ev=>change(ev.target.value?{id,event,value:number?ev.target.valueAsNumber:ev.target.value}:{id,event})}/></label>}
  </div>;
}

function Editor({p,c,change,earlier}:{
  p:StudioProject;c:Check;change:(v:Check)=>void;earlier:DemoStep[];
}) {
  const e=c.expect;
  const set=(expect:Observation)=>change({...c,expect});
  return <>
    <Names title="预期说明" value={c.name} change={name=>change({...c,name})}
      locked={!!p.translations.entries.find(t=>t.owner===c.id)?.override}/>
    <div className="control-fields">
      <Choice label="核对内容" value={e.kind} options={kinds} set={kind=>set(fresh(p,kind))}/>
      <Quantity label="观察时长（毫秒）" min={e.kind==='silent'||e.kind==='duration'?1:0} value={e.within}
        set={within=>set({...e,within})}/>
      {'scope' in e && <Choice label="事件范围" options={{caused:'本次操作引起',all:'包含背景事件'}} value={e.scope}
        set={scope=>set({...e,scope})}/>}
    </div>
    {e.kind==='state' && <ConditionFields p={p} c={e.test} set={test=>set({...e,test})}/>}
    {e.kind==='silent' && <small>观察至时限。重计时、重响、新动作也计入。原有响应按时结束不算新增。</small>}
    {e.kind==='count' && <>
      <Match p={p} title="核对" match={e.target} change={target=>set({...e,target})}/>
      <Quantity label="预期次数" value={e.count} min={0} max={Number.MAX_SAFE_INTEGER} set={count=>set({...e,count})}/>
    </>}
    {e.kind==='duration' && <>
      <Choice label="时长起点所属步骤" value={e.fromStep??''}
        options={{'':'本步骤',...Object.fromEntries(earlier.filter(s=>s.command).map(s=>[s.id,s.name.zh]))}}
        set={id=>{const next={...e};if(id) next.fromStep=id;else delete next.fromStep;set(next);}}/>
      <Match p={p} title="开始" match={e.start} change={start=>set({...e,start})}/>
      <Match p={p} title="结束" match={e.end} change={end=>set({...e,end})}/>
      <div className="control-fields">
        <Quantity label="预期持续（毫秒）" value={e.ms} set={ms=>set({...e,ms})}/>
        <Quantity label="容差（毫秒）" value={e.tolerance} min={0} set={tolerance=>set({...e,tolerance})}/>
      </div>
    </>}
    {e.kind==='sequence' && <>
      {e.targets.map((m,i)=><div key={i} className="row">
        <Match p={p} title={'顺序 '+(i+1)} match={m} change={value=>set({...e,targets:e.targets.map((v,j)=>i===j?value:v)})}/>
        <button disabled={e.targets.length<2} onClick={()=>set({...e,targets:e.targets.filter((_,j)=>j!==i)})}>删去第 {i+1} 项</button>
      </div>)}
      <button onClick={()=>set({...e,targets:[...e.targets,first(p,'pressed')]})}>追加事件</button>
    </>}
  </>;
}

export function Expectations({p,checks,earlier,set}:{
  p:StudioProject;checks:Check[];earlier:DemoStep[];set:(checks:Check[])=>void;
}) {
  return <>
    <div className="row">
      <h2 className="grow">独立预期 · {checks.length}</h2>
      <button onClick={()=>set([...checks,{id:keyFor('check'),name:{zh:'预期 '+(checks.length+1),en:'Check '+(checks.length+1)},
        expect:fresh(p,'count')}])}>添加预期</button>
    </div>
    {!checks.length && <p className="order-issue">尚无人工预期。可以保留草稿，补齐后才能验证。</p>}
    {checks.map((c,i)=><section key={c.id} className="field-block" aria-label={'预期 '+(i+1)}>
      <div className="row"><strong className="grow">预期 {i+1}</strong>
        <button onClick={()=>set(checks.filter(row=>row.id!==c.id))}>移除预期 {i+1}</button>
      </div>
      <Editor p={p} c={c} earlier={earlier} change={v=>set(checks.map(row=>row.id===c.id?v:row))}/>
    </section>)}
  </>;
}
