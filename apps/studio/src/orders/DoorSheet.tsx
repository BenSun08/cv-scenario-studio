import { useState } from 'react';
import type { Source } from '@cv/core';
import {
  configureDoor, doorSettings, impactOf, openSources, rebaseSaved, sensorRemoval,
  type DoorSettings, type StudioProject,
} from '@cv/project';
import { sourceLabel } from './DelayPanel';
import { Choice, Quantity, Requirements, Toggle, toggleKey } from './Fields';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { objectName } from './labels';
import { Sheet } from './OrderControls';

const tabs = {motion:'运动与防夹',...sourceLabel,takeover:'来源接管'};
type Tab = keyof typeof tabs;
type Mode = 'manual'|'timed'|'conditional';
type Props = {p:StudioProject;door:string;initial:Tab;close:()=>void;apply:Edit};
type Editor = Pick<Props,'p'|'door'> & {v:DoorSettings;patch:(change:Partial<DoorSettings>)=>void};

export function removeSensorPlan(p:StudioProject,door:string):Proposal {
  const {next,rows,sources,obstructed} = sensorRemoval(p,door);
  const names = sources.map(key=>sourceLabel[key]).join('、');
  const summary = names ? names+' 改为手动关闭' : '三种来源已是手动关闭';
  return {next,rows,title:objectName(p,door)+'取消防夹 · '+summary+(obstructed?' · 清除初态阻挡':'')+
    '。保留原流程和规则，若仍依赖防夹，需重新安装或处理关联。'};
}

function Motion({p,v,patch}:Editor) {
  return <>
    <div className="control-fields">
      <Quantity label="开门运动（毫秒）" value={v.openingMs} set={openingMs=>patch({openingMs})}/>
      <Quantity label="关门运动（毫秒）" value={v.closingMs} set={closingMs=>patch({closingMs})}/>
    </div>
    <div className="field-block">
      <h3>防夹时点</h3>
      {v.sensor?<div className="row">
        <Toggle label="关门前检查" checked={v.sensor.before} set={before=>patch({sensor:{...v.sensor!,before}})}/>
        <Toggle label="关门中保护" checked={v.sensor.during} set={during=>patch({sensor:{...v.sensor!,during}})}/>
      </div>:<small>未配防夹，所有来源仅手动关闭。可在门控页添加设备。</small>}
      <small>关门中触发保护会从当前开度重开，保留本轮控制来源。手动关门也遵循这些设置。</small>
    </div>
    <div className="field-block">
      <h3>开关开启时保持</h3>
      {p.devices.switches.map(s=><Toggle key={s.id} label={'保持 · '+s.name.zh} checked={v.holds.includes(s.id)}
        set={on=>patch({holds:toggleKey(v.holds,s.id,on)})}/>)}
      <small>已关闭的门不会主动开启。所有原因解除后，从完整延时重新计时。</small>
    </div>
  </>;
}

function Access({p,v,door,patch,source,conditional,condition,timed,limit}:Editor & {
  source:Source;conditional:boolean;condition:(value:boolean)=>void;timed:boolean;limit:(v:boolean)=>void;
}) {
  const entry = v[source];
  const settings = (change:Partial<typeof entry>)=>patch({[source]:{...entry,...change}});
  const memory = entry.memory;
  const groups = p.rules.groups.filter(g=>g.operate?.door===door && g.operate.source===source);
  const close = entry.close;
  const mode:Mode = !close?'manual':conditional?'conditional':'timed';
  return <>
    {source==='manual'?<div className="field-block">
      <small>手动开门不读取乘客自助许可，也不暂存自助请求。</small>
      {!!entry.requires.length && <p>原单手动开门条件（只读） · {entry.requires.map(r=>
        objectName(p,r.id)+(r.on?'开':'关')).join('、')}</p>}
      {!!memory && <small>原单记忆字段（只读） · {memory==='until-cancel'?'保留到取消':memory+' ms'}</small>}
    </div>:
      <div className="field-block">
        <h3>{sourceLabel[source]}自助开门</h3>
        <Requirements p={p} items={entry.requires} label="开门许可" set={requires=>settings({requires})}/>
        <div className="control-fields">
          <Choice label="许可不足时" value={timed?'timed':memory==='until-cancel'?memory:'none'}
            options={{none:'不记忆，需重按',timed:'限时记忆','until-cancel':'保留到取消'}}
            set={value=>{limit(value==='timed');settings({memory:value==='none'?0:value==='timed'?8000:'until-cancel'});}}/>
          {typeof memory==='number' && timed &&
            <Quantity label="记忆时长（毫秒）" value={memory} set={memory=>settings({memory})}/>}
        </div>
        {groups.map(g=><div key={g.id}>
          <small>按键 · {p.rules.inputs.filter(i=>i.group===g.id).map(i=>objectName(p,i.button)).join('、')||'无直接按键'} → 请求 · {g.name.zh}</small>
          <Toggle label={'重按刷新 · '+g.name.zh} checked={v.refresh.includes(g.id)} disabled={!memory||memory==='until-cancel'}
            set={on=>patch({refresh:toggleKey(v.refresh,g.id,on)})}/>
        </div>)}
        {!groups.length && <small>无关联请求。可在请求与反馈中设置开门动作。</small>}
      </div>}
    <div className="field-block">
      <div className="control-fields">
        <Choice label="关门方式" value={mode} disabled={!v.sensor}
          options={{manual:'A 手动',timed:'B 定时',conditional:'C 条件与定时'}} set={value=>{
            condition(value==='conditional');
            settings({close:value==='manual'?null:{ms:close?.ms??5000,
              requires:value==='conditional'?close?.requires??[]:[]}});
          }}/>
        {close && <Quantity label="关门延时（毫秒）" value={close.ms} set={ms=>settings({close:{...close,ms}})}/>}
      </div>
      {close && conditional && <Requirements label="关门条件" p={p} items={close.requires}
        set={requires=>settings({close:{...close,requires}})}/>}
      {!v.sensor && <small>未配防夹，无法启用定时。</small>}
      <Toggle label="全开后重复操作重新计时" checked={entry.renew} set={renew=>settings({renew})}/>
      <small>从全开且符合关门条件时计时。未接管时，重复操作仍沿用原控制来源的关门方式。</small>
    </div>
  </>;
}

export function DoorSheet({p,door,initial,close,apply}:Props) {
  const [v,set] = useState(()=>doorSettings(p,door));
  const [limits,changeLimits] = useState(()=>openSources.filter(s=>typeof v[s].memory==='number' && v[s].memory!==0));
  const [conditional,conditions] = useState(()=>openSources.filter(s=>v[s].close?.requires.length));
  const [tab,show] = useState<Tab>(initial);
  const [proposal,prepare] = useState<Proposal>();
  const [error,fail] = useState('');
  const patch = (delta:Partial<DoorSettings>)=>{set({...v,...delta});fail('');};
  function review() {
    try {
      const invalid = limits.find(s=>!Number.isSafeInteger(v[s].memory) || Number(v[s].memory)<1 || Number(v[s].memory)>3600000);
      if (invalid) throw Error(sourceLabel[invalid]+'记忆时长须为 1 到 3600000 的整数毫秒');
      const missing = conditional.find(s=>!v[s].close?.requires.length);
      if (missing) throw Error(sourceLabel[missing]+'条件定时至少需要一项附加条件');
      const next = configureDoor(p,door,v);
      if (next===p) throw Error('没有实际变化');
      const key=p.rules.policies.find(r=>r.door===door)!.id;
      const summary=openSources.map(source=>{
        const timer=v[source].close;
        const opening=sourceLabel[source]+'开门 → ';
        if (!timer) return opening+'手动关闭';
        return opening+(timer.requires.length?'条件满足后延时 '+timer.ms+' ms 关闭':timer.ms+' ms 后关闭');
      });
      prepare({next,title:objectName(p,door)+' · '+summary.join(' / '),
        rows:impactOf(p,[door,key])});
    } catch (e) {fail(String(e).slice(0,240));}
  }
  if (proposal) return <ImpactSheet p={p} proposal={proposal} close={()=>prepare(undefined)}
    accept={()=>{apply(()=>rebaseSaved(proposal.next,p));close();}}/>;
  return <Sheet title={'G1 · '+objectName(p,door)} onClose={close}>
    <div className="row">{(Object.keys(tabs) as Tab[]).map(t=>
      <button key={t} aria-pressed={t===tab} onClick={()=>show(t)}>{tabs[t]}</button>)}</div>
    {tab==='motion'?<Motion {...{p,v,door,patch}}/>:tab==='takeover'?<>
      <small>默认保留原来源。仅允许已获准的操作接管，接管后按新来源重新核对计时。</small>
      {openSources.map(from=><div className="field-block" key={from}>
        {openSources.filter(to=>from!==to).map(to=><Toggle key={to}
          label={'允许 '+sourceLabel[from]+' → '+sourceLabel[to]}
          checked={v.takeover.some(t=>t.from===from && t.to===to)}
          set={on=>patch({takeover:on?[...v.takeover,{from,to}]:v.takeover.filter(t=>t.from!==from || t.to!==to)})}/>)}
      </div>)}
    </>:<Access {...{p,v,door,patch}} source={tab} conditional={conditional.includes(tab)} timed={limits.includes(tab)}
      limit={on=>changeLimits(old=>on?[...old.filter(x=>x!==tab),tab]:old.filter(x=>x!==tab))}
      condition={on=>conditions(old=>on?[...old.filter(x=>x!==tab),tab]:old.filter(x=>x!==tab))}/>}
    {error && <div className="order-issue" role="alert">{error}</div>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" onClick={review}>核对门控</button></div>
  </Sheet>;
}
