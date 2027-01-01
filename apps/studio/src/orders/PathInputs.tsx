import { useState } from 'react';
import type { Operation, Simulation } from '@cv/core';
import { ruleTargets, type StudioProject, type TrialStep } from '@cv/project';
import { Choice, Quantity } from './Fields';
import { objectName } from './labels';
import { optionsFor } from './RuleFields';

export const inputs = {press:'按下按钮',switch:'开关输入',door:'手动开关门',sensor:'防夹输入',power:'整车电源',clear:'清除请求',wait:'仅推进时间'};
type Kind = keyof typeof inputs;
type Pick = {kind:Kind;id:string};

function relatedInputs(p:StudioProject,id:string):Pick[] {
  const choices = new Map<string,Pick>();
  function add(kind:Kind,key:string) {choices.set(kind+'/'+key,{kind,id:key});}
  if (p.devices.buttons.some(d=>d.id===id)) add('press',id);
  if (p.devices.switches.some(d=>d.id===id)) add('switch',id);
  if (p.vehicle.doors.some(d=>d.id===id)) add('door',id);
  for (const s of p.devices.sensors) if (s.id===id) add('sensor',s.door);
  const groups = new Set(p.rules.groups.filter(g=>g.id===id || g.operate?.door===id ||
    g.lights.some(l=>l.channel===id) || !!g.sound && p.devices.buzzer.id===id).map(g=>g.id));
  for (const binding of p.rules.inputs) if (groups.has(binding.group)) add('press',binding.button);
  for (const r of p.rules.logic) if (r.id===id || [...r.hit,...r.miss].some(a=>a.id===id || groups.has(a.id)))
    for (const key of r.scope) add(r.trigger in inputs ? r.trigger as Kind : 'door',key);
  return [...choices.values()];
}

export function operation(kind:Kind,id:string,on:boolean):Operation|undefined {
  switch(kind) {
    case 'switch': case 'sensor': return {kind,id,on};
    case 'press': return {kind,id};
    case 'door': return {kind,id,open:on};
    case 'clear': return {kind};
    case 'power': return {kind,on};
    case 'wait': return;
  }
}

export function stepName(p:StudioProject,step:TrialStep) {
  const a = step.action;
  if (!a) return inputs.wait;
  const who = 'id' in a ? objectName(p,a.id) : '';
  const state = 'on' in a ? a.on?'开':'关' : 'open' in a ? a.open?'开门':'关门' : '';
  return [inputs[a.kind],who,state].filter(Boolean).join(' · ');
}

export function PathInputs({p,sim,selected,append}:{
  p:StudioProject;sim:Simulation;selected:string;append:(step:TrialStep)=>void;
}) {
  const related = relatedInputs(p,selected);
  const [{kind,id},choose] = useState<Pick>(()=>related[0] ?? {kind:'press',id:''});
  const [on,set] = useState(true);
  const [ms,time] = useState(0);
  const targeted = kind==='press'||kind==='switch'||kind==='door'||kind==='sensor';
  const keys = targeted ? ruleTargets(p,kind) : [];
  const key = keys.includes(id)?id:keys[0]??'';
  const canRun = (!targeted||!!key) && Number.isSafeInteger(ms) && ms>=0 && (ms>0||kind!=='wait');
  return <div className="field-block">
    {!!related.length && <details><summary>与选中对象相关的输入 · {related.length}</summary>
      {related.map(i=><button key={i.kind+i.id} onClick={()=>choose(i)}>
        {inputs[i.kind]} {i.kind==='power'?'':objectName(p,i.id)}</button>)}
    </details>}
    <Choice label="输入类型" value={kind} options={inputs} set={k=>choose({kind:k,id:''})}/>
    {targeted && <Choice label="操作对象" options={optionsFor(p,keys)} value={key} set={id=>choose({kind,id})}/>}
    {targeted && !key && <small>没有可用的实装设备</small>}
    {kind!=='press' && kind!=='clear' && kind!=='wait' && <Choice label="目标状态" value={on?'on':'off'}
      options={kind==='door'?{on:'开门',off:'关门'}:kind==='sensor'?{on:'有阻挡',off:'无阻挡'}:{on:'开启',off:'关闭'}}
      set={v=>set(v==='on')}/>}
    <Quantity label="经过时间（毫秒）" min={0} value={ms} set={time}/>
    <small>先推进时间，再执行输入。同一时刻的输入优先于自动关门。</small>
    <button className="primary" disabled={!canRun} onClick={()=>{
      const action = operation(kind,key,on);
      append({at:sim.now+ms,...(action&&{action})});
      time(0);
    }}>执行输入</button>
    <button disabled={sim.next===undefined} onClick={()=>append({at:sim.next!})}>前进到下一事件</button>
  </div>;
}
