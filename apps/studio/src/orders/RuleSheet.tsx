import { useState } from 'react';
import {
  applyRulePreset, configureRule, impactOf, rebaseSaved, representativeChanges, ruleCandidate, ruleSettings, ruleTargets,
  type RulePreset, type RuleSettings, type StudioProject,
} from '@cv/project';
import { DecisionTable } from './DecisionTable';
import { Choice } from './Fields';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { Sheet } from './OrderControls';
import { optionsFor, RuleFields } from './RuleFields';

type Props = {p:StudioProject; apply:Edit; select:(id:string)=>void;close:()=>void};
function review(p:StudioProject,next:StudioProject,id:string,title:string,select:Props['select']):Proposal {
  const changes = representativeChanges(p,next).map(c=>c.scene+' 代表 '+c.before.join('、')+' → '+c.after.join('、'));
  const rule = next.rules.logic.find(r=>r.id===id)!;
  return {title:[title,...changes].join(' · '),next,finish:()=>select(id),
    rows:impactOf(p,[id,...rule.scope,...rule.hit.map(a=>a.id),...rule.miss.map(a=>a.id)])};
}

function Confirm({p,proposal,cancel,apply,close}:Omit<Props,'select'> & {proposal:Proposal;cancel:()=>void}) {
  return <ImpactSheet p={p} proposal={proposal} close={cancel} accept={()=>{
    apply(()=>rebaseSaved(proposal.next,p));proposal.finish?.();close();
  }}/>;
}

export function PresetSheet({p,select,close,apply}:Props) {
  const [code,choose] = useState<RulePreset['code']>('assist');
  const switches = ruleTargets(p,'switch');
  const [name,setName] = useState('');
  const [permission,permit] = useState(switches[0]??'');
  const [trigger,scope] = useState(switches[0]??'');
  const [target,send] = useState(p.rules.groups[0]?.id ?? '');
  const [error,fail] = useState('');
  const [proposal,prepare] = useState<Proposal>();
  const events = (type:typeof code)=>type==='assist'?switches:ruleTargets(p,'press');
  const group = code==='permission'?p.rules.inputs.find(i=>i.button===trigger)?.group ?? '':target;
  if (proposal) return <Confirm {...{p,proposal,close,apply}} cancel={()=>prepare(undefined)}/>;
  return <Sheet title="功能预设" onClose={close}>
    <Choice label="预设" value={code} options={{assist:'开关联动请求',signal:'按键增加请求',permission:'按键受开关许可'}} set={v=>{
      choose(v);scope(events(v)[0]??'');fail('');
    }}/>
    <div className="reference-intro">
      <strong>T2 · 版本 1</strong>
      {code==='assist'?'开关开启时发出请求，关闭时解除该请求。':code==='permission'?
        '按下时核对开关，满足则提出原绑定请求，否则明确拒绝。':'按键同时提出原有请求和此处选择的请求。'}
      <small>复制本次对象和参数。今后的编辑只改变当前规则。</small>
    </div>
    <label>预设规则名<input value={name} maxLength={120} onChange={e=>setName(e.target.value)}/></label>
    <Choice label="触发对象" value={trigger} options={optionsFor(p,events(code))} set={scope}/>
    {code==='permission' && <Choice label="许可开关" value={permission} options={optionsFor(p,switches)} set={permit}/>}
    <Choice label="关联请求" value={group} options={optionsFor(p,ruleTargets(p,'group'))} disabled={code==='permission'} set={send}/>
    {error && <p className="order-issue" role="alert">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" disabled={!name.trim() || !group || !trigger || code==='permission'&&!permission} onClick={()=>{
        try {
          const result = applyRulePreset(p,{code,trigger,title:name,target:group,...(code==='permission'&&{permission})});
          prepare(review(p,result.project,result.id,'应用预设 · '+name,select));
        } catch(e) {fail(String(e).slice(0,200));}
      }}>按值复制</button></div>
  </Sheet>;
}

export function RuleSheet({p,select,close,apply,id}:Props & {id?:string}) {
  const [v,set] = useState<RuleSettings>(()=>id?ruleSettings(p,id):{
    title:'',trigger:'press',scope:ruleTargets(p,'press').slice(0,1),when:{kind:'power',on:true},mode:'match',
    priority:10,hit:[{kind:'request',id:p.rules.groups[0]?.id??''}],miss:[],noop:false,
  });
  const [key] = useState(()=>id??'draft-'+crypto.randomUUID());
  const [table,show] = useState<ReturnType<typeof ruleCandidate>>();
  const [proposal,prepare] = useState<Proposal>();
  const [error,fail] = useState('');
  if (proposal) return <Confirm {...{p,proposal,close,apply}} cancel={()=>prepare(undefined)}/>;
  function submit() {
    fail('');
    try {
      if (!table) {show(ruleCandidate(p,v,key));return;}
      const result=configureRule(p,v,id);
      if (result.project===p) {fail('没有实际变化');return;}
      prepare(review(p,result.project,result.id,'更新规则 · '+v.title,select));
    } catch (e) {
      fail(e instanceof Error && e.name!=='ZodError'?e.message:
        '请核对名称、作用范围、条件与动作。条件最多嵌套五层，命中至少一项动作，优先级为 0–999 的整数。');
    }
  }
  return <Sheet title={table?'L2 判定表':'L1 规则编辑'} onClose={close}>
    {table ? <DecisionTable p={p} r={table.rule} issues={table.issues}/> : <RuleFields p={p} v={v} set={set}/>}
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions">
      {table?<button onClick={()=>{show(undefined);fail('');}}>返回规则</button>:<button onClick={close}>取消</button>}
      <button className="primary" disabled={!!table?.issues.some(i=>i.blocking || i.code==='MISSING_BRANCH')}
        onClick={submit}>{table?'核对规则':'展开判定表'}</button>
    </div>
  </Sheet>;
}
