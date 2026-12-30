import { useState } from 'react';
import {
  addRequest, configureRequest, impactOf, ordinaryPreset, rebaseSaved, representativeChanges, requestSettings,
  type StudioProject,
} from '@cv/project';
import { ClearFields, LampFields, repeatMode, repeatNames, SoundFields } from './FeedbackFields';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import type { Edit } from './InitialPanel';
import { channelName, objectName } from './labels';
import { Sheet } from './OrderControls';
import './authoring.css';

type Group = StudioProject['rules']['groups'][number];
type Props = {p:StudioProject; selected:string;select:(id:string)=>void;apply:Edit;
  trace:(id:string)=>void;locate:(id:string)=>void};
type EditorProps = Pick<Props,'p'|'select'|'apply'> & {close:()=>void};

export function describeLights(p:StudioProject,g:Group) {
  return g.lights.map(l=>channelName(p,l.channel)+(l.ms?' '+l.ms+' ms':' 随请求')).join('、') || '无灯光输出';
}

export function requestMode(p:StudioProject,g:Group) {
  return repeatNames[repeatMode(g.repeat)]+' · '+(g.clear.length ?
    g.clear.map(id=>objectName(p,id)).join('、')+(g.at==='opening'?'开始开门清除':'完全打开清除') :
    g.operate?'执行开门后结束':'手动或规则清除');
}

function NewRequest({p,apply,select,close}:EditorProps) {
  const [name,set] = useState({zh:'',en:''});
  const [error,fail] = useState('');
  return <Sheet title="新建请求组" onClose={close}>
    {(['zh','en'] as const).map(k=><label key={k}>请求{k==='zh'?'中文':'英文'}名
      <input value={name[k]} maxLength={512} onChange={e=>set({...name,[k]:e.target.value})}/></label>)}
    <small>添加后配置输出与清除方式，再从按钮属性或业务规则建立触发。</small>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions">
      <button onClick={close}>取消</button>
      <button className="primary" disabled={!name.zh.trim() || !name.en.trim()} onClick={()=>{
        try {
          const {id,project} = addRequest(p,name);
          apply(()=>project);select(id);close();
        } catch (e) { fail(String(e)); }
      }}>添加请求</button>
    </div>
  </Sheet>;
}

export function RequestSheet({p,apply,close,group:g}:EditorProps & {group:Group}) {
  const [v,set] = useState(()=>requestSettings(p,g.id));
  const [section,show] = useState(0);
  const [proposal,review] = useState<Proposal>();
  const [error,fail] = useState('');
  const [preset,applied] = useState(false);
  const patch = (fields:Partial<typeof v>)=>{set({...v,...fields});fail('');};
  function prepare() {
    try {
      const next = configureRequest(p,g.id,v);
      if (next===p) {fail('没有实际变化');return;}
      const changes = representativeChanges(p,next).map(r=>r.scene+' 代表 '+r.before.join('、')+' → '+r.after.join('、'));
      const updated = next.rules.groups.find(row=>row.id===g.id)!;
      review({title:[g.name.zh,requestMode(next,updated),describeLights(next,updated),...changes].join(' · '),
        rows:impactOf(p,[g.id,...g.lights.map(l=>l.id),...g.linked,...v.linked,...(g.sound?[g.sound.id]:[])]),next});
    } catch(e) {
      fail(e instanceof Error && e.name!=='ZodError' ? e.message :
        '请核对数值。时长为 1–3600000 毫秒的整数，间隔可为 0，次数为 1–100 次。');
    }
  }
  if (proposal) return <ImpactSheet p={p} proposal={proposal} close={()=>review(undefined)} accept={()=>{
    apply(()=>rebaseSaved(proposal.next,p));close();
  }}/>;
  const Fields = [ClearFields,LampFields,SoundFields][section]!;
  return <Sheet title={'配置反馈 · '+g.name.zh} onClose={close}>
    <div className="row">{['重复与清除','灯光与背光','声音与开门'].map((name,index)=>
      <button key={name} onClick={()=>show(index)} aria-pressed={index===section}>{name}</button>)}</div>
    {section===0 && <div className="field-block">
      <div className="row">
        <button onClick={()=>{
          try {
            const {requires,linked,operate}=v;
            set({...ordinaryPreset(p,g.id),requires,linked,operate});
            applied(true);fail('');
          } catch(e) {fail(String(e));}
        }}>套用普通下车</button>
        {preset && <small>已载入预设，可继续修改</small>}
      </div>
      <small>门关时等任一门开，门开时亮 1.3 秒。启用下车提示、司机 STOP 和单声蜂鸣。保留许可、背光联动及开门动作。</small>
    </div>}
    <Fields p={p} v={v} patch={patch}/>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button className="primary" onClick={prepare}>核对反馈</button></div>
  </Sheet>;
}

export function RequestPanel({p,selected,select,apply,trace,locate}:Props) {
  const [modal,open] = useState<'new'|'edit'>();
  const [term,search] = useState('');
  const groups = p.rules.groups;
  const origin = p.rules.inputs.find(i=>i.button===selected)?.group;
  const g = groups.find(r=>r.id===selected || r.id===origin) ??
    groups.find(r=>r.lights.some(l=>l.channel===selected) || r.sound?.device===selected) ?? groups[0];
  const candidates = groups.filter(r=>(r.name.zh+' '+r.name.en+' '+r.id).toLowerCase().includes(term.trim().toLowerCase()));
  const hardware = p.rules.inputs.filter(i=>i.group===g?.id).map(i=>i.button);
  const scenes = p.scenarios.scenes.filter(s=>s.buttons.some(b=>hardware.includes(b))).map(s=>s.id);
  const props = {p,apply,select,close:()=>open(undefined)};
  return <div className="authoring-panes">
    <aside className="panel">
      <div className="section-title"><h2>请求组 · {groups.length}</h2>
        <button onClick={()=>open('new')}>新建请求组</button></div>
      <div className="pane-body"><input type="search" aria-label="查找请求" placeholder="搜索中英文名称或标识"
        value={term} onChange={e=>search(e.target.value)}/></div>
      <div className="choice-list">{candidates.slice(0,100).map(r=><button key={r.id}
        aria-pressed={r===g} aria-label={'选择请求 '+r.name.zh} onClick={()=>select(r.id)}>
        <strong>{r.name.zh}</strong>
        <small>{r.lights.length} 路灯光{r.sound && ' · 蜂鸣'}{r.operate && ' · '+objectName(p,r.operate.door)}</small>
      </button>)}</div>
      {(!candidates.length || candidates.length>100) && <p className="pane-body">{!candidates.length?'无匹配请求':'仅列前 100 项，请用搜索缩小范围。'}</p>}
    </aside>
    {g && <section className="panel">
      <div className="section-title"><h2>{g.name.zh}</h2><button className="primary" onClick={()=>open('edit')}>编辑反馈</button></div>
      <div className="pane-body">
        <div className="row">
          {hardware.map(k=><button key={k} onClick={()=>locate(k)}>{objectName(p,k)} ↗</button>)}
          <small>{scenes.join('、') || '无场景按键'} · 同组按键共用一个请求</small>
        </div>
        <dl>
          <dt>重复与结束</dt><dd>{requestMode(p,g)}</dd>
          <dt>门已开</dt><dd>{g.whenOpenMs?g.whenOpenMs+' ms':'随请求'}</dd>
          <dt>联动背光</dt><dd>{g.linked.map(k=>objectName(p,k)).join('、') || '仅被按下的按钮'}</dd>
          <dt>请求许可</dt><dd>{g.requires.map(r=>objectName(p,r.id)+(r.on?' 开':' 关')).join('、') || '无附加开关'}</dd>
          <dt>开门动作</dt><dd>{g.operate?objectName(p,g.operate.door)+(g.operate.source==='outside'?' · 车外':' · 车内'):'无'}</dd>
        </dl>
        <div className="matrix-scroll">
          <table className="policy-matrix">
            <thead><tr><th>已启用输出</th><th>时长</th><th>重复 / 重叠</th><th>清除</th><th>试演</th></tr></thead>
            <tbody>{g.lights.map(l=><tr key={l.id}>
              <th>{channelName(p,l.channel)}</th>
              <td>{l.ms?l.ms+' ms':'随请求'}</td><td>{g.repeat.retime && l.retime?'计时中可重计':'不重计'}</td>
              <td>{l.residual?'继续余时':'随请求'}</td>
              <td><button aria-label={'反查'+channelName(p,l.channel)} onClick={()=>trace(l.channel)}>反查 ↗</button></td>
            </tr>)}
            {g.sound && <tr><th>蜂鸣器</th>
              <td>{g.sound.count==='continuous'?'持续':g.sound.count+' × '+g.sound.ms+' ms'}</td>
              <td>{{ignore:'忽略',queue:'排队',restart:'重新鸣响'}[g.sound.overlap]}</td><td>随请求</td>
              <td><button aria-label="反查蜂鸣器" onClick={()=>trace(p.devices.buzzer.id)}>反查 ↗</button></td>
            </tr>}</tbody>
          </table>
        </div>
        {!g.sound && !g.lights.length && <p>尚未启用灯光或声音。</p>}
        <small>反查可比较配置和试演时仍在生效的需求。确认变更后请核实来源，重新开始试演。</small>
      </div>
    </section>}
    {modal==='new' && <NewRequest {...props}/>}
    {g && modal==='edit' && <RequestSheet {...props} group={g}/>}
  </div>;
}
