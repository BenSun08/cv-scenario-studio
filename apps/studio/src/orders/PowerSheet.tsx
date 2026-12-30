import { useState } from 'react';
import {
  configurePower, impactOf, powerIssues, powerSettings, rebaseSaved, retentionKey, type Retention, type StudioProject,
} from '@cv/project';
import { Choice } from './Fields';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { objectName } from './labels';
import { Sheet } from './OrderControls';

const categories = {waiting:'暂存请求',active:'活动请求',feedback:'反馈计时',switch:'开关状态',door:'车门上下文'};
const clocks = {freeze:'冻结余时',continue:'继续计时'};
const actions = {wait:'等待新指令',check:'重新核对许可',restore:'恢复有效状态'};
const defaults = {waiting:'清除等待',active:'清除请求',feedback:'终止灯光及蜂鸣',switch:'开关复位',door:'取消计时，保留门位与防夹，停位等待'};
type Kind = Retention['kind'];

export function powerSummary(p:StudioProject,v:Retention) {
  const clock = v.kind==='switch'?'无计时':v.kind==='door' && v.resume==='wait'?'不续计':clocks[v.clock];
  return categories[v.kind]+' · '+objectName(p,v.id)+' · '+clock+' · '+actions[v.resume];
}

export function PowerSheet({p,apply,close}:{p:StudioProject;apply:Edit;close:()=>void}) {
  const [values,set] = useState(()=>powerSettings(p));
  const targets = (k:Kind)=>k==='door'?p.vehicle.doors:k==='switch'?p.devices.switches:p.rules.groups;
  const initial = (kind:Kind):Retention=>({kind,id:targets(kind)[0]?.id??'',clock:'freeze',
    resume:kind==='waiting'||kind==='door'?'check':'restore'});
  const [v,choose] = useState<Retention>(()=>initial('waiting'));
  const [editing,edit] = useState<number>();
  const [changed,stage] = useState(false);
  const [proposal,prepare] = useState<Proposal>();
  const [error,fail] = useState('');
  const reset = ()=>{choose(initial(v.kind));edit(undefined);stage(false);fail('');};
  function update(change:Partial<Retention>) {choose({...v,...change});stage(true);fail('');}
  function include() {
    const next = editing===undefined?[...values,v]:values.map((r,i)=>i===editing?v:r);
    const issues = powerIssues(p,next);
    if (issues.length) {fail(issues[0]!);return;}
    set(next);reset();
  }
  function review() {
    try {
      const next=configurePower(p,values);
      if (next===p) throw Error('没有实际变化');
      const all=[...powerSettings(p),...values];
      prepare({next,title:'断电保持 · '+values.length+' 项覆盖，其他对象沿用默认',rows:impactOf(p,all.map(r=>r.id))});
    } catch (e) {fail(String(e).slice(0,240));}
  }
  if (proposal) return <ImpactSheet p={p} proposal={proposal} close={()=>prepare(undefined)}
    accept={()=>{apply(()=>rebaseSaved(proposal.next,p));close();}}/>;
  const commands = v.kind==='door'||v.kind==='waiting';
  const group = p.rules.groups.find(g=>g.id===v.id);
  const residualOnly = group?.operate && !group.clear.length && group.lights.some(l=>l.residual && l.ms);
  const issues = powerIssues(p,values);
  return <Sheet title="G3 · 断电保持" onClose={close}>
    <small>断电期间门不运动、灯灭、蜂鸣停止。只有仍有效的保留对象才会恢复。一键清除始终取消请求和反馈。</small>
    <div className="field-block">
      <div className="control-fields">
        <Choice label="保留类别" value={v.kind} options={categories} disabled={editing!==undefined}
          set={kind=>update(initial(kind))}/>
        <Choice label="保留对象" value={v.id} options={Object.fromEntries(targets(v.kind).map(d=>[d.id,objectName(p,d.id)]))}
          disabled={editing!==undefined} set={id=>update({id})}/>
      </div>
      <small>订单默认 · {defaults[v.kind]}</small>
      <div className="control-fields">
        <Choice label="断电时钟" value={v.clock} options={clocks} disabled={v.kind==='switch'||v.kind==='door'&&v.resume==='wait'}
          set={clock=>update({clock})}/>
        {commands?<Choice label="再上电动作" value={v.resume==='check'?'check':'wait'}
          options={{check:actions.check,wait:actions.wait}} set={resume=>update({resume})}/>:
          <Choice label="再上电动作" disabled value="restore" options={{restore:actions.restore}} set={()=>{}}/>}
      </div>
      <small>{v.kind==='waiting'?'暂存要求自助开门已配置记忆。等待新指令时需重按。':
        residualOnly?'开门请求会立即结束。要保留延续灯光，请添加活动请求和反馈计时两项。灯光按反馈时钟恢复，不会重发请求。':
        v.kind==='feedback'?'先保留活动请求。反馈可使用独立时钟。':v.kind==='door'?
          '时钟用于自动关门倒计时。等待新指令时不续计。重新检查许可还须满足当前防夹与保持条件。':
          v.kind==='switch'?'仅保留开关状态，没有计时任务。':'只保留未结束的请求。可单独设置反馈计时。'}</small>
      <div className="row"><button disabled={!v.id} onClick={include}>{editing===undefined?'添加保留':'更新保留'}</button>
        {(changed||editing!==undefined) && <button onClick={reset}>放弃本项输入</button>}</div>
    </div>
    <h3>对象覆盖 · {values.length}</h3>
    {!values.length && <small>全部沿用订单默认</small>}
    {values.map((item,i)=><div key={retentionKey(item)} className="signal-row">
      <strong>{powerSummary(p,item)}</strong>
      <small>默认 · {defaults[item.kind]}</small>
      <div className="row">
        <button disabled={changed||editing!==undefined} onClick={()=>{edit(i);choose(item);fail('');}}>编辑保留</button>
        <button disabled={changed||editing!==undefined} onClick={()=>{set(values.filter((_,n)=>n!==i));fail('');}}>恢复订单默认</button>
      </div>
    </div>)}
    {(error || !!issues.length) && <div className="order-issue" role="alert">{error || issues[0]}</div>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={changed||editing!==undefined||!!issues.length} onClick={review}>核对断电策略</button></div>
  </Sheet>;
}
