import type { DemoStep, Initial, Operation, Words } from '@cv/core';
import { ruleTargets, type StudioProject } from '@cv/project';
import { Choice, Quantity, Toggle, toggleKey } from '../Fields';
import { objectName } from '../labels';
import { inputs, operation, stepName } from '../PathInputs';
import { ConditionFields, optionsFor } from '../RuleFields';
import { conditionName } from '../DecisionTable';

export const keyFor = (kind:string) => kind+'-'+crypto.randomUUID();
export const commandName = (p:StudioProject,cmd:Operation|null) => cmd ? stepName(p,{at:0,action:cmd}) : '仅观察状态';
export const when = (p:StudioProject,t:DemoStep['timing']) => t.kind==='delay' ? '+'+t.ms+' ms' :
  '等待 '+conditionName(p,t.test)+(t.stableMs?' 持续 '+t.stableMs+' ms':'')+' · 上限 '+t.limitMs+' ms';

export function Names({title,value,change,locked=false}:{
  title:string;value:Words;change:(v:Words)=>void;locked?:boolean;
}) {
  return <div className="control-fields">
    {(['zh','en'] as const).map(lang=><label key={lang}>{title} · {lang==='zh'?'中文':'英文'}
      <input maxLength={512} value={value[lang]} readOnly={locked} onChange={e=>change({...value,[lang]:e.target.value})}/>
    </label>)}
    {locked && <small>已有人工覆盖，请从双语校对修改。</small>}
  </div>;
}

export function StartFields({p,value,change}:{p:StudioProject;value:Initial;change:(v:Initial)=>void}) {
  const list=(field:'on'|'obstructed'|'open',keys:string[],suffix:string)=>
    [...new Set([...keys,...value[field]])].map(id=><Toggle key={field+id}
      label={'流程初态 · '+objectName(p,id)+suffix+(!keys.includes(id)?'（目标失效）':'')}
      checked={value[field].includes(id)} set={v=>change({...value,[field]:toggleKey(value[field],id,v)})}/>);
  return <fieldset className="flow-start"><legend>独立初态</legend>
    <Toggle label="流程初态 · 电源" checked={value.power} set={power=>change({...value,power})}/>
    {list('on',ruleTargets(p,'switch'),'')}
    {list('open',ruleTargets(p,'door'),'打开')}
    {list('obstructed',ruleTargets(p,'sensor'),'防夹')}
    <button onClick={()=>change(structuredClone(p.order.initial))}>从订单初态复制</button>
  </fieldset>;
}

export function ActionFields({p,cmd,change,record=false}:{
  p:StudioProject;cmd:Operation|null;change:(cmd:Operation|null)=>void;record?:boolean;
}) {
  const kind=cmd?.kind ?? 'wait';
  const targeted=kind==='press'||kind==='sensor'||kind==='switch'||kind==='door';
  const targets=targeted?ruleTargets(p,kind):[];
  const id=cmd && 'id' in cmd?cmd.id:'';
  const on=cmd && 'on' in cmd?cmd.on:cmd && 'open' in cmd?cmd.open:true;
  return <div className="control-fields">
    <Choice<string> label="步骤操作" value={kind}
      options={{...inputs,wait:record?'仅推进时间':'仅观察状态'}}
      set={key=>{
        const k=key as keyof typeof inputs;
        const list=k==='wait'||k==='clear'?[]:ruleTargets(p,k);
        change(operation(k,list[0]??'',true)??null);
      }}/>
    {targeted && <Choice label="步骤目标" value={id} options={{
      ...(!targets.includes(id) && {[id]:'目标缺失，请重选'}),...optionsFor(p,targets),
    }} set={key=>change(operation(kind,key,on)??null)}/>}
    {cmd && ('on' in cmd || 'open' in cmd) && <Choice label="步骤目标状态" value={on?'yes':'no'}
      options={kind==='door'?{yes:'开门',no:'关门'}:kind==='sensor'?{yes:'有阻挡',no:'无阻挡'}:{yes:'开启',no:'关闭'}}
      set={value=>change(operation(kind,id,value==='yes')??null)}/>}
  </div>;
}

export function TimingFields({p,t,change}:{p:StudioProject;t:DemoStep['timing'];change:(v:DemoStep['timing'])=>void}) {
  return <div className="field-block">
    <div className="control-fields">
      <Choice label="执行时机" options={{delay:'自动间隔',wait:'等待状态'}} value={t.kind}
        set={kind=>change(kind==='delay'?{kind,ms:0}:{kind,test:{kind:'power',on:true},limitMs:12000,stableMs:0})}/>
      {t.kind==='delay'?<Quantity label="自动间隔（毫秒）" value={t.ms} min={0} set={ms=>change({...t,ms})}/>:
        <><Quantity label="持续满足（毫秒）" value={t.stableMs} min={0} set={stableMs=>change({...t,stableMs})}/>
          <Quantity label="等待上限（毫秒）" value={t.limitMs} set={limitMs=>change({...t,limitMs})}/></>}
    </div>
    {t.kind==='wait' && <>
      <ConditionFields p={p} c={t.test} set={test=>change({...t,test})}/>
      <small>条件中断会重新计算持续时间，等待上限不变。填 0 表示满足时立即执行。</small>
    </>}
  </div>;
}
