import type { Condition, Intent, StateTest, VehicleRule } from '@cv/core';
import { ruleTargets, type RuleSettings, type StudioProject } from '@cv/project';
import { Choice, Quantity, Toggle, toggleKey } from './Fields';
import { objectName } from './labels';

export const triggers = {press:'按下按钮',switch:'开关输入',sensor:'防夹输入',power:'电源变化',
  opening:'开始开门',opened:'完全打开',closing:'开始关门',closed:'完全关闭'};
export const kinds = {power:'整车电源',switch:'车辆开关',door:'车门位置',sensor:'防夹输入',
  request:'请求已受理',waiting:'等待许可',light:'灯光输出',all:'全部满足',any:'任一满足',not:'取反'};
export const motions = {closed:'全关',opening:'开门中',open:'全开',closing:'关门中',stopped:'停位'};
export const intents = {request:'提出请求',release:'解除请求',reject:'拒绝请求',open:'请求开门',close:'请求关门'};
const initial = ():StateTest => ({kind:'power',on:true});
export const optionsFor = (p:StudioProject,keys:string[])=>Object.fromEntries(keys.map(k=>[k,objectName(p,k)]));
const first = (p:StudioProject,kind:Parameters<typeof ruleTargets>[1])=>ruleTargets(p,kind)[0] ?? '';

function changeKind(p:StudioProject,c:Condition,kind:Condition['kind']):Condition {
  if (kind==='all' || kind==='any') return {kind,tests:'tests' in c?c.tests:[c]};
  if (kind==='not') return {kind,test:c};
  if (kind==='power') return initial();
  const id = first(p,kind);
  return kind==='door'?{kind,id,phase:'open'}:{kind,id,on:true};
}

export function ConditionFields({p,c,set,path='1',remove}:{
  p:StudioProject;c:Condition;set:(v:Condition)=>void;path?:string;remove?:()=>void;
}) {
  const name = '条件 '+path;
  const compound = path.split('.').length<=5;
  const types = Object.fromEntries(Object.entries(kinds).filter(([key])=>compound || !['all','any','not'].includes(key)));
  const candidates = 'id' in c ? ruleTargets(p,c.kind) : [];
  return <div className="test-block">
    <div className="control-fields">
      <Choice<string> label={name+' · 类型'} value={c.kind} options={types} set={kind=>set(changeKind(p,c,kind as Condition['kind']))}/>
      {'id' in c && <Choice label={name+' · 对象'} value={c.id} options={{
        ...(!candidates.includes(c.id) && {[c.id]:'缺少对象，请重选'}),...optionsFor(p,candidates),
      }} set={id=>set({...c,id})}/>}
      {'on' in c && <Choice label={name+' · 状态'} value={c.on?'on':'off'} options={{on:'是 / 开',off:'否 / 关'}}
        set={v=>set({...c,on:v==='on'})}/>}
      {'phase' in c && <Choice label={name+' · 状态'} value={c.phase} options={motions} set={phase=>set({...c,phase})}/>}
    </div>
    {'test' in c && <ConditionFields p={p} path={path+'.1'} c={c.test} set={test=>set({...c,test})}/>}
    {'tests' in c && <>
      {c.tests.map((child,index)=><ConditionFields p={p} key={index} c={child} path={path+'.'+(index+1)}
        set={v=>set({...c,tests:c.tests.map((x,i)=>i===index?v:x)})}
        {...(c.tests.length>1 && {remove:()=>set({...c,tests:c.tests.filter((_,i)=>i!==index)})})} />)}
      <button disabled={c.tests.length>=32} onClick={()=>set({...c,tests:[...c.tests,initial()]})}>添加条件 {path}</button>
    </>}
    {remove && <button className="link" onClick={remove}>移除条件 {path}</button>}
  </div>;
}

function Actions({p,label,actions,set}:{p:StudioProject;label:string;actions:Intent[];set:(v:Intent[])=>void}) {
  const type = (kind:Intent['kind'])=>kind==='open'||kind==='close'?'door':'group';
  return <div className="field-block">
    <div className="row"><h3 className="grow">{label}</h3><button
      onClick={()=>set([...actions,{kind:'request',id:first(p,'group')}])}>添加{label}动作</button></div>
    {actions.map((a,index)=>{
      const prefix = label+' '+(index+1);
      const replace = (value:Intent) => set(actions.map((old,i)=>i===index?value:old));
      const targets = ruleTargets(p,type(a.kind));
      return <div className="intent-row" key={index}>
        <Choice label={prefix+' · 意图'} value={a.kind} options={intents}
          set={kind=>replace({kind,id:type(kind)===type(a.kind)?a.id:first(p,type(kind))})}/>
        <Choice label={prefix+' · 目标'} value={a.id} options={{
          ...(!targets.includes(a.id) && {[a.id]:'目标缺失，请重选'}),...optionsFor(p,targets),
        }} set={id=>replace({...a,id})}/>
        <button aria-label={'移除'+prefix} onClick={()=>set(actions.filter((_,i)=>i!==index))}>移除</button>
      </div>;
    })}
  </div>;
}

export function lifecycle(r:Pick<VehicleRule,'hit'|'miss'>) {
  const targets = r.hit.filter(a=>a.kind==='request').map(a=>a.id);
  if (targets.length && r.miss.length===targets.length && targets.every(id=>r.miss.some(a=>a.kind==='release' && a.id===id))) return 'release';
  return r.miss.length?'custom':'group';
}

export function RuleFields({p,v,set}:{p:StudioProject;v:RuleSettings;set:(v:RuleSettings)=>void}) {
  const patch = (delta:Partial<RuleSettings>)=>set({...v,...delta});
  const targets = ruleTargets(p,v.trigger);
  const requests = v.hit.filter(a=>a.kind==='request');
  return <>
    <label>规则名称<input value={v.title} maxLength={120} onChange={e=>patch({title:e.target.value})}/></label>
    <div className="control-fields">
      <Choice label="触发事件" value={v.trigger} options={triggers}
        set={trigger=>patch({trigger,scope:ruleTargets(p,trigger).slice(0,1)})}/>
      <Choice label="触发方式" value={v.mode} options={{match:'当前满足',enter:'刚进入满足'}}
        set={mode=>patch({mode})}/>
      <Quantity label="互斥优先级" min={0} max={999} value={v.priority} set={priority=>patch({priority})}/>
    </div>
    <div>
      <h3>作用范围 · {v.scope.length} 项</h3>
      <div className="batch-list">{[...new Set([...targets,...v.scope])].map(id=><Toggle key={id}
        label={targets.includes(id)?objectName(p,id):'失效对象 · '+id}
        checked={v.scope.includes(id)} set={on=>patch({scope:toggleKey(v.scope,id,on)})}/>)}</div>
      {v.trigger==='press' && v.scope.map(key=>{
        const input = p.rules.inputs.find(i=>i.button===key);
        return <p key={key}><small>原绑定 · {objectName(p,key)} → {input?objectName(p,input.group):'缺少绑定'}</small></p>;
      })}
      {!targets.length && <small>当前没有可用设备，请先补齐实装。</small>}
    </div>
    <div><h3>判断条件</h3><small>“刚进入”只在条件从假变真时执行命中动作。仍为真时跳过两条分支。</small></div>
    <ConditionFields p={p} c={v.when} set={when=>patch({when})}/>
    <Actions p={p} label="命中" actions={v.hit} set={hit=>patch({hit})}/>
    {!!requests.length && <Choice label="请求生命周期" value={!v.noop&&!v.miss.length?'unspecified':lifecycle(v)} options={{
      unspecified:'未指定，需明确选择',
      group:'按请求组的结束条件清除',release:'本规则未命中时也解除命中请求',custom:'自行编排未命中动作',
    }} set={life=>{
      if (life==='unspecified') patch({miss:[],noop:false});
      else if (life==='release') patch({miss:requests.map(a=>({kind:'release',id:a.id})),noop:false});
      else if (life==='group') patch({miss:[],noop:true});
      else patch({noop:false,miss:v.miss.length?v.miss:[{kind:'reject',id:requests[0]!.id}]});
    }}/>}
    <small>生命周期选项会替换下方的未命中动作。只影响本规则，其他规则仍按各自条件判定。</small>
    <Actions p={p} label="未命中" actions={v.miss} set={miss=>patch({miss,noop:false})}/>
    {!v.miss.length && <Toggle label="未命中明确无动作" checked={v.noop} set={noop=>patch({noop})}/>}
    <small>按键原有请求仍会提出。要阻止它，需对该输入关联的请求明确选择“拒绝请求”。门控决定开关门能否实际执行。</small>
  </>;
}
