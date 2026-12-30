import { useState } from 'react';
import { byId, Simulation } from '@cv/core';
import {
  buttonSettings, configureButton, impactOf, installation, lightStates, mergeButtons, previewOrder,
  rebaseSaved, referenceButton, representativeChanges, representativeKeys, restoreButtonField,
  serviceNames, splitButton, type ButtonField, type ButtonSettings, type ReferenceCopy, type StudioProject,
} from '@cv/project';
import { describeLights, requestMode } from './RequestPanel';
import { Sheet } from './OrderControls';
import { ImpactSheet, type Proposal } from './ImpactSheet';
import { areas } from './geometry';
import { channelName, objectName } from './labels';
import type { Edit } from './InitialPanel';

const pageNames = ['身份与安装','请求与背光','拆分与合并','参考对照'];
const symbols = { stop:'STOP', chair:'轮椅', stroller:'婴儿车', combo:'组合图案', cane:'拄拐老人' };
const states = { off:'未上电', standby:'待机', ready:'许可满足', waiting:'等待许可', active:'受理' };
const colors = { red:'红色', green:'绿色', dark:'熄灭' };
type Props = { p:StudioProject; id:string; quick:boolean; close:()=>void; reference:ReferenceCopy;
  apply:Edit; select:(id:string)=>void; locate:()=>void; request:(id:string)=>void };
type Offer = (title:string,build:()=>StudioProject,targets?:string[],focus?:string)=>void;

function compareFields(p:StudioProject, key:string, ref:StudioProject, selected:ButtonSettings) {
  const old = referenceButton(p,key,ref);
  const v = old.values;
  const rows: {field:ButtonField; label:string; before:string; now:string; blocked?:boolean}[] = [
    {field:'zh',label:'中文名',before:v.name.zh,now:selected.name.zh},
    {field:'en',label:'英文名',before:v.name.en,now:selected.name.en},
    {field:'quantity',label:'实装数量',before:String(v.quantity ?? '未知'),now:String(selected.quantity ?? '未知')},
    {field:'symbol',label:'图案',before:symbols[v.symbol],now:symbols[selected.symbol]},
    {field:'service',label:'用途',before:serviceNames[v.service],now:serviceNames[selected.service]},
    ...lightStates.map(field=>({field,label:states[field]+'背光',before:colors[v.backlight[field]],now:colors[selected.backlight[field]]})),
  ];
  const absent = !old.group || !p.rules.groups.some(g=>g.id===old.group);
  rows.push({field:'group',label:'请求组',before:objectName(ref,v.group),now:objectName(p,selected.group),blocked:absent});
  rows.push({field:'linked',label:'联动范围',before:v.linked.map(id=>objectName(ref,id)).join('、')||'无',
    now:selected.linked.map(id=>objectName(p,id)).join('、')||'无',blocked:old.group!==selected.group || !old.linked});
  return rows.map(row=>({...row,changed:row.field==='group' ? old.group !== selected.group :
    row.field==='linked' ? old.linked?.join('/') !== selected.linked.join('/') : row.before !== row.now}));
}

function ReferenceFields({p,id,reference,offer}: Pick<Props,'p'|'id'|'reference'> & {offer:Offer}) {
  const ref = reference.project;
  if (!p.studio.reference) return <p>空白新单，没有参考订单值。字段依据和本单来源可在“来源核实”查看。</p>;
  if (!ref) return <p className="order-issue">{reference.reason ?? '缺少参考快照'}</p>;
  const selected = buttonSettings(p,id);
  let rows;
  try { rows = compareFields(p,id,ref,selected); }
  catch { return <p className="order-issue">参考订单没有此按键的对应项。</p>; }
  return <>
    <p>参考修订 {ref.manifest.revision} · {p.studio.reference.snapshot}　{rows.filter(row=>row.changed).length} 项差异</p>
    <div className="matrix-scroll"><table className="policy-matrix">
      <thead><tr><th>属性</th><th>参考订单</th><th>当前已应用</th><th>来源与恢复</th></tr></thead>
      <tbody>{rows.map(row=>{
        const field = lightStates.some(s=>s===row.field) ? '/backlight/'+row.field :
          ['zh','en'].includes(row.field) ? '/name/'+row.field : '/'+row.field;
        const owner = row.field==='linked' ? selected.group :
          row.field==='group' ? p.rules.inputs.find(i=>i.button===id)?.id : id;
        const source = p.sources.records.find(r=>r.owner===owner && r.field===field) ??
          p.sources.records.find(r=>r.owner===owner && !r.field);
        return <tr key={row.field}>
          <th>{row.label}</th><td>{row.before}</td><td>{row.changed ? <strong>{row.now}</strong> : row.now}</td>
          <td><small>{source?.version} · {source?.state==='verified' ? '已核实' : '待核实'}</small>
            {row.blocked ? <p>缺少对应依赖</p> : row.changed &&
              <button aria-label={'恢复'+row.label} onClick={()=>offer('恢复'+row.label+' · '+row.now+' → '+row.before,
                ()=>restoreButtonField(p,id,row.field,ref))}>按项恢复</button>}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </>;
}

function Units({p,id,offer}: Pick<Props,'p'|'id'> & {offer:Offer}) {
  const [units,setUnits] = useState('1');
  const [target,choose] = useState('');
  const keys = representativeKeys(p);
  const b = byId(p.devices.buttons,id);
  const others = p.devices.buttons.filter(x=>x.id!==id && keys.get(id)===keys.get(x.id) && installation(p,x.id)==='present');
  const amount = Number(units);
  return <>
    <p>实装 {b.quantity ?? '未知'} 件。仅部分实物改变逻辑时，先拆出独立设备。等效时仍使用一个展示位置。</p>
    <div className="row">
      <label className="grow">拆出数量<input type="number" min={1} value={units} onChange={e=>setUnits(e.target.value)}/></label>
      <button disabled={!b.quantity || b.quantity < 2} onClick={()=>offer('拆分代表 · '+b.quantity+' → '+(b.quantity!-amount)+' + '+amount,
        ()=>splitButton(p,id,amount).project,[id],'split')}>拆分代表</button>
    </div>
    <p>合并会保留目标位置，原设备归入移除记录。原流程、预期若仍指向移除对象，必须另行核对。</p>
    <div className="row">
      <label className="grow">合并到<select value={target} onChange={e=>choose(e.target.value)}>
        <option value="">{others.length ? '选择保留的设备' : '没有其他等效设备'}</option>
        {others.map(x=><option key={x.id} value={x.id}>{x.name.zh} · {x.quantity ?? '未知'} 件</option>)}
      </select></label>
      <button disabled={!target} onClick={()=>offer('合并代表 · '+b.name.zh+' → '+objectName(p,target)+' · 合计 '+
        ((b.quantity ?? 0)+(others.find(x=>x.id===target)?.quantity ?? 0))+' 件',()=>mergeButtons(p,target,id),[id,target],target)}>合并代表</button>
    </div>
  </>;
}

export function ButtonSheet({p,id,quick,close,reference,apply,select,locate,request}:Props) {
  const [mode,change] = useState(quick ? '快速修改' : pageNames[0]!);
  const [initial] = useState(()=>buttonSettings(p,id));
  const [v,set] = useState(initial);
  const [proposal,prepare] = useState<Proposal>();
  const [error,fail] = useState('');
  const [result,setResult] = useState('');
  const b = byId(p.devices.buttons,id);
  const mount = byId(p.vehicle.mounts,b.mountId);
  const group = byId(p.rules.groups,v.group);
  const dirty = JSON.stringify(v)!==JSON.stringify(initial);
  const offer:Offer = (title,build,targets=[id],focus=id)=>{
    try {
      const next = build();
      if (next===p) { fail('没有实际变化'); return; }
      const moves = representativeChanges(p,next).map(s=>s.scene+' 代表 '+s.before.join('、')+' → '+(s.after.join('、') || '停用'));
      const nextId = focus==='split' ? next.devices.buttons.at(-1)!.id : focus;
      prepare({ title:[title,...moves].join(' · '),next,rows:impactOf(p,targets),finish:()=>select(nextId) });
    } catch (e) { fail(e instanceof Error ? e.message.slice(0,240) : '输入无效'); }
  };
  if (proposal) return <ImpactSheet p={p} proposal={proposal} close={()=>prepare(undefined)} accept={()=>{
    apply(()=>rebaseSaved(proposal.next,p)); proposal.finish?.(); close();
  }}/>;
  function trial() {
    try {
      const sim = new Simulation(previewOrder(p));
      sim.advance(0,[{kind:'press',id}]);
      const events = sim.events.filter(e=>['pending','accepted','rejected','opening'].includes(e.kind));
      const outcomes:Record<string,string> = {pending:'等待许可',accepted:'已受理',rejected:'未受理',opening:'开始开门'};
      setResult([events.map(e=>objectName(p,e.subject)+' · '+outcomes[e.kind]).join('、') || '没有动作',
        ...sim.channels.map(key=>channelName(p,key)),sim.ringing && '蜂鸣中','背光'+colors[sim.backlight(id) as keyof typeof colors]].filter(Boolean).join(' · '));
      fail('');
    } catch { fail('请先在来源核实中处理未决项，核对本单配置后重试。'); }
  }
  const color = (s:typeof lightStates[number])=><label key={s}>{states[s]}背光
    <select value={v.backlight[s]} onChange={e=>set({...v,backlight:{...v.backlight,[s]:e.target.value}})}>
      {Object.entries(colors).map(([key,title])=><option key={key} value={key}>{title}</option>)}
    </select></label>;
  return <Sheet title={quick ? '快速修改' : '按钮属性'} onClose={close}>
    <div className="row"><strong className="grow">{b.name.zh}</strong><small>{objectName(p,mount.door)} · {areas[mount.mount]}</small></div>
    {!quick && <div className="row">{pageNames.map(n=><button key={n} aria-pressed={mode===n}
      disabled={dirty && (n===pageNames[2] || n===pageNames[3])} onClick={()=>{change(n);fail('');}}>{n}</button>)}</div>}
    {(quick || mode===pageNames[0]) && <>
      {!quick && <div className="control-fields">{(['zh','en'] as const).map(lang=><label key={lang}>按键{lang==='zh'?'中文':'英文'}名
        <input value={v.name[lang]} maxLength={512} onChange={e=>set({...v,name:{...v.name,[lang]:e.target.value}})} /></label>)}</div>}
      <div className="control-fields">
        <label>按键数量<input type="number" min={1} placeholder="未知" value={v.quantity ?? ''}
          onChange={e=>set({...v,quantity:e.target.value==='' ? null : Number(e.target.value)})} /></label>
        <label>实物图案<select value={v.symbol} onChange={e=>set({...v,symbol:e.target.value as ButtonSettings['symbol']})}>
          {Object.entries(symbols).map(([key,t])=><option key={key} value={key}>{t}</option>)}</select></label>
        {quick ? color('active') : <label>按键用途<select value={v.service} onChange={e=>set({...v,service:e.target.value as ButtonSettings['service']})}>
          {Object.entries(serviceNames).map(([key,t])=><option key={key} value={key}>{t}</option>)}</select></label>}
      </div>
      <small>实物 STOP 印字与司机 STOP 灯独立。修改图案可能影响场景。仅部分按钮变化请先拆分。</small>
      {!quick && <button disabled={dirty} onClick={()=>{close();locate();}}>调整安装位置</button>}
    </>}
    {mode===pageNames[1] && <>
      <label>所属请求组<select value={v.group} onChange={e=>{
        const g = byId(p.rules.groups,e.target.value);
        set({...v,group:g.id,linked:[...g.linked]});
      }}>{p.rules.groups.map(g=><option key={g.id} value={g.id}>{g.name.zh}</option>)}</select></label>
      <div className="reference-intro">已关联 · {describeLights(p,group)}
        {group.sound && ' · 蜂鸣'}{group.operate && ' · '+objectName(p,group.operate.door)+'开门'}
        <small>{requestMode(p,group)}</small>
        <button disabled={dirty} onClick={()=>{close();request(group.id);}}>配置所属请求</button>
        <small>同组判断重复，切换场景不产生按键事件。</small></div>
      <div className="control-fields">{lightStates.map(color)}</div>
      <small>请求清除后依当前电源与许可回到未上电、待机或许可满足状态。</small>
      <details open><summary>本组联动背光 · {v.linked.length} 个</summary>
        <p className="muted">被按下的按钮随自身请求变色。勾选的按钮还会随本组其他输入一起变色。</p>
        <div className="batch-list">{p.devices.buttons.map(other=><label className="check-line" key={other.id}>
          <input type="checkbox" aria-label={'联动 · '+other.name.zh} checked={v.linked.includes(other.id)}
            onChange={e=>set({...v,linked:e.target.checked ? [...v.linked,other.id] : v.linked.filter(k=>k!==other.id)})} />
          {other.name.zh}</label>)}</div></details>
    </>}
    {mode===pageNames[2] && <Units p={p} id={id} offer={offer}/>}
    {mode===pageNames[3] && <ReferenceFields p={p} id={id} reference={reference} offer={offer}/>}
    {result && <p role="status" className="reference-intro">订单初态 · 0 秒　{result}</p>}
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions"><button onClick={close}>取消</button>
      <button disabled={dirty} onClick={trial}>试按已应用值</button>
      {(quick || mode===pageNames[0] || mode===pageNames[1]) && <button className="primary" disabled={!dirty} onClick={()=>{
        if (v.quantity !== null && (!Number.isSafeInteger(v.quantity) || v.quantity<1)) {fail('数量应为正整数，未知请留空');return;}
        offer('修改按键 · '+b.name.zh,()=>configureButton(p,id,v),[id,initial.group,v.group,...initial.linked,...v.linked]);
      }}>核对按键</button>}
    </div>
  </Sheet>;
}
