import { useMemo, useState } from 'react';
import {
  diagnoseRules, impactOf, rebaseSaved, removeRule, representativeChanges, type StudioProject,
} from '@cv/project';
import { DecisionTable, RuleSummary } from './DecisionTable';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { objectName } from './labels';
import { triggers } from './RuleFields';
import { PresetSheet, RuleSheet } from './RuleSheet';

type Props = {p:StudioProject;selected:string;select:(id:string)=>void;apply:Edit;replay:(id:string)=>void};
export function LogicPanel({p,selected,select,apply,replay}:Props) {
  const [dialog,open] = useState<'new'|'preset'|'edit'>();
  const [term,search] = useState('');
  const [table,show] = useState(false);
  const [error,fail] = useState('');
  const [proposal,prepare] = useState<Proposal>();
  const list = p.rules.logic;
  const rule = list.find(r=>r.id===selected) ?? list.find(r=>r.scope.includes(selected) ||
    [...r.hit,...r.miss].some(a=>a.id===selected)) ?? list[0];
  const rows = list.filter(r=>(objectName(p,r.id)+' '+r.id+' '+triggers[r.trigger]).toLowerCase().includes(term.trim().toLowerCase()));
  const issues = useMemo(()=>table?diagnoseRules(p,rule?.id):[],[table,p,rule]);
  const props = {p,apply,select:(id:string)=>{select(id);show(false);search('');},close:()=>open(undefined)};
  function retire() {
    if (!rule) return;
    try {
      const next = removeRule(p,rule.id);
      const changed = representativeChanges(p,next).map(c=>c.scene+' 新代表 '+c.after.join('、'));
      prepare({next,title:['移除 '+objectName(p,rule.id),...changed].join(' · '),rows:impactOf(p,[rule.id,...rule.scope])});
    } catch(e) {fail(String(e));}
  }
  return <div className="authoring-panes">
    <aside className="panel">
      <div className="section-title"><h2>业务规则 · {list.length}</h2></div>
      <div className="pane-body">
        <div className="row"><button onClick={()=>open('preset')}>功能预设</button>
          <button className="primary" onClick={()=>open('new')}>新建规则</button></div>
        <input type="search" placeholder="名称、触发事件或标识" aria-label="搜索规则" value={term} onChange={e=>search(e.target.value)}/>
      </div>
      <div className="choice-list">
        {rows.slice(0,100).map(r=><button key={r.id} data-rule-id={r.id} aria-label={'选择规则 '+objectName(p,r.id)}
          aria-pressed={r===rule} onClick={()=>{select(r.id);fail('');}}>
          <strong>{objectName(p,r.id)}</strong>
          <small>{triggers[r.trigger]} · {r.scope.length} 个对象 · 优先级 {r.priority}</small>
        </button>)}
      </div>
      {rows.length>100 && <small className="pane-body">仅列前 100 项，输入标识可定位其他规则。</small>}
    </aside>
    <section className="panel">
      {!rule?<div className="pane-body">
        <h2>从一项车辆动作开始</h2>
        <p>当前按键已按原有请求组响应。选择“功能预设”让一个开关控制请求，或新建跨设备规则。</p>
        <small>规则提出意图。请求组决定灯光、声音和清除，门控决定能否执行开门或关门。</small>
      </div>:<>
        <div className="section-title">
          <h2>{objectName(p,rule.id)}</h2>
          <div className="row"><button aria-pressed={!table} onClick={()=>show(false)}>L1 规则</button>
            <button aria-pressed={table} onClick={()=>show(true)}>L2 判定表</button>
            <button onClick={()=>replay(rule.id)}>L3 事件回放</button>
            <button className="primary" onClick={()=>open('edit')}>编辑规则</button>
          </div>
        </div>
        <div className="pane-body">
          {error && <p className="order-issue" role="alert">{error}</p>}
          <RuleSummary p={p} r={rule}/>
          {table ? <DecisionTable p={p} r={rule} issues={issues.filter(i=>i.code==='CONFLICT' || i.code==='PARTIAL' || !i.rules.length || i.rules.includes(rule.id))}/> :
            <div className="row"><small className="grow">同目标的互斥意图按优先级取最高者。数字越大越优先。</small>
              <button onClick={retire}>移除规则</button></div>}
        </div>
      </>}
    </section>
    {dialog==='preset' && <PresetSheet {...props}/>}
    {dialog==='new' && <RuleSheet {...props}/>}
    {dialog==='edit' && rule && <RuleSheet {...props} id={rule.id}/>}
    {proposal && <ImpactSheet p={p} proposal={proposal} close={()=>prepare(undefined)} accept={()=>{
      apply(()=>rebaseSaved(proposal.next,p));prepare(undefined);select(proposal.next.rules.logic[0]?.id??p.order.id);
    }}/>}
  </div>;
}
