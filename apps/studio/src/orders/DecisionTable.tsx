import type { Condition, Intent, VehicleRule } from '@cv/core';
import { decisionTable, describeBranches, type RuleIssue, type StudioProject } from '@cv/project';
import { objectName } from './labels';
import { intents, kinds, motions, triggers } from './RuleFields';
import { repeatMode, repeatNames } from './FeedbackFields';

export const branchNames = {hit:'命中',miss:'未命中',unchanged:'仍满足 · 跳过'};
export const valueName = (v:string|boolean) => typeof v==='boolean' ? (v?'是':'否') :
  ({...motions,request:'已受理',waiting:'等待许可',inactive:'无请求'} as Record<string,string>)[v] ?? v;

export function conditionName(p:StudioProject,c:Condition):string {
  if ('tests' in c) return '('+c.tests.map(t=>conditionName(p,t)).join(c.kind==='all'?' 且 ':' 或 ')+')';
  if ('test' in c) return '非('+conditionName(p,c.test)+')';
  return kinds[c.kind]+('id' in c?' · '+objectName(p,c.id):'')+' = '+valueName('phase' in c?c.phase:c.on);
}

export function actionNames(p:StudioProject,actions:Intent[]) {
  return actions.map(a=>intents[a.kind]+' · '+objectName(p,a.id)).join('，') || '无动作';
}

export function RuleSummary({p,r}:{p:StudioProject;r:VehicleRule}) {
  const info = p.studio.ruleInfo?.find(i=>i.owner===r.id);
  return <div data-testid="rule-summary" className="field-block">
    <strong>{triggers[r.trigger]} · {r.scope.map(k=>objectName(p,k)).join('、')}</strong>
    <small>{r.mode==='enter'?'刚进入满足':'当前满足'} · 优先级 {r.priority}
      {' · '}{info?'修订 '+info.revision:'继承自工程'}{info?.preset && ' · T2 / '+info.preset.code+' v'+info.preset.version}</small>
    <dl><dt>条件</dt><dd>{conditionName(p,r.when)}</dd>
      <dt>命中</dt><dd>{actionNames(p,r.hit)}</dd>
      <dt>未命中</dt><dd>{r.miss.length || info?.noop?actionNames(p,r.miss):'未配置'}</dd></dl>
    {info?.preset && <details><summary>应用时的预设值</summary>
      <p>{conditionName(p,info.preset.values.when)} · 优先级 {info.preset.values.priority}</p>
      <p>命中 → {actionNames(p,info.preset.values.hit)}　未命中 → {actionNames(p,info.preset.values.miss)}</p>
    </details>}
  </div>;
}

export function Findings({p,issues}:{p:StudioProject;issues:RuleIssue[]}) {
  if (!issues.length) return <small>已查范围内无静态冲突，仍需按实际事件核对。</small>;
  return <div className="logic-notes">{issues.slice(0,30).map((i,n)=><div key={n} className={i.blocking?'order-issue':'policy-summary'}>
    <strong>{i.detail}</strong>
    <small>{i.rules.map(k=>objectName(p,k)).join(' · ')}</small>
  </div>)}{issues.length>30 && <small>共 {issues.length} 项，列出前 30 项。</small>}</div>;
}

export function DecisionTable({p,r,issues}:{p:StudioProject;r:VehicleRule;issues:RuleIssue[]}) {
  const table = decisionTable(r);
  const branches = describeBranches({...p,rules:{...p.rules,logic:[r]}});
  return <>
    <div className="reference-intro"><strong>当前状态组合 · {table.rows.length} / {Number.isFinite(table.total)?table.total:'超出计数范围'}</strong>
      <small>仅展开参与条件的状态。非电源事件只在上电时判定。时序、可达性、实际许可与并发需要重放。</small>
      {!!table.unchecked && <strong>未穷举 · {Number.isFinite(table.unchecked)?'余 '+table.unchecked+' 组':'余量超出精确计数范围'}</strong>}
    </div>
    <Findings p={p} issues={issues}/>
    <div className="matrix-scroll logic-table" data-testid="rule-table"><table className="policy-matrix">
      <thead><tr>{table.dimensions.map((axis,n)=><th key={n}>{kinds[axis.kind]}<br/>{objectName(p,axis.id)}</th>)}
        <th>分支</th><th>意图</th></tr></thead>
      <tbody>{table.rows.map((row,i)=><tr key={i}>
        {row.values.map((v,k)=><td key={k}>{valueName(v)}</td>)}
        <td>{branchNames[row.branch]} {row.canSkip && <small>刚进入执行，仍满足跳过</small>}</td>
        <td>{actionNames(p,row.branch==='unchanged'?[]:r[row.branch])}</td>
      </tr>)}</tbody>
    </table></div>
    <div data-testid="branches" className="field-block">
      <h3>待动态核对的分支</h3>
      {branches.map(b=><div key={b.key}><strong>{branchNames[b.branch]}</strong> {p.rules.logic.some(rule=>rule.id===r.id)?<code>{b.key}</code>:<small>应用后生成分支标识</small>}
        {b.requests.map((t,i)=><p key={i}>{objectName(p,t.group)} · {repeatNames[repeatMode(t.repeat)]}
          {t.operate && ' · '+objectName(p,t.operate.door)+' · '+(t.operate.source==='outside'?'车外':'车内')+
            ' · '+(t.memory==='until-cancel'?'记忆到取消':t.memory?'记忆 '+t.memory+' ms':'无记忆')+
            ' · '+(t.closeMs?t.closeMs+' ms 后关门':'手动关闭')}
          {t.repeat.refresh && ' · 等待时可刷新'}</p>)}
      </div>)}
    </div>
  </>;
}
