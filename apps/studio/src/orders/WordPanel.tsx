import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ObservationReply, Words } from '@cv/core';
import { editWording, phraseBook, resetWording, wordCatalog, type StudioProject, type WordRow } from '@cv/project';
import type { Edit } from './InitialPanel';
import { Sheet } from './OrderControls';
import { makeTrial, TrialFrame, type Trial } from './TrialFrame';
import './wording.css';

export type WordIntent={target:string;preview?:boolean};
type Props={p:StudioProject;version:number;pending:boolean;apply:Edit;table:boolean;
  intent:WordIntent|undefined;open:(v:WordIntent|undefined)=>void;jump:(row:WordRow)=>void};
const options=['全部状态','阻断项','缺译','待核对','术语提示','印字不符','引用失效','动态参数','人工覆盖'];
function matches(row:WordRow,status:string) {
  if(status==='全部状态') return true;
  if(status==='阻断项') return row.issues.length>0;
  if(status==='术语提示') return row.tips.length>0;
  if(status==='人工覆盖') return row.custom;
  if(status==='缺译') return row.issues.some(i=>i==='缺中文'||i==='缺英文');
  if(status==='动态参数') return Object.keys(row.params).length>0 || row.issues.some(i=>i.includes('参数'));
  return row.issues.some(i=>i.includes(status));
}
function Status({row}:{row:WordRow}) {
  return <>
    {row.issues.map(msg=><span className="chip warning" key={msg}>{msg}</span>)}
    {row.tips.map(tip=><small key={tip}>{tip} · 仅提示</small>)}
    {!row.issues.length && <small>{row.source} · {row.custom?'已核对':'按模板'}</small>}
  </>;
}

function Table({rows,open,jump,pending}:Pick<Props,'open'|'jump'|'pending'>&{rows:WordRow[]}) {
  const [area,setArea]=useState('');
  const [status,filter]=useState(options[0]!);
  const [query,search]=useState('');
  const [page,more]=useState(1);
  const blocked=rows.filter(r=>r.issues.length).length;
  const shown=rows.filter(r=>(!area||area===r.area) && matches(r,status) &&
    [r.label,r.owner,r.words.zh,r.words.en,r.resolved.en,r.resolved.zh].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="panel word-review">
    <div className="section-title">
      <h2>T2 · 双语校对</h2>
      <button className={'chip '+(blocked?'warning':'okay')} onClick={()=>{setArea('');filter('阻断项');search('');}}>
        {blocked} 项阻断</button>
      <span className="muted">按流程和设备核对。术语建议不影响验证。</span>
    </div>
    <div className="pane-body">
      <div className="row">
        <label>模块 <select value={area} onChange={e=>{setArea(e.target.value);more(1);}}>
          <option value="">全部模块</option>
          {[...new Set(rows.map(r=>r.area))].map(a=><option key={a}>{a}</option>)}
        </select></label>
        <label>校对状态 <select value={status} onChange={e=>{filter(e.target.value);more(1);}}>
          {options.map(o=><option key={o}>{o}</option>)}
        </select></label>
        <input type="search" className="grow" aria-label="搜索文案" placeholder="搜索设备、步骤或中英文" value={query}
          onChange={e=>{search(e.target.value);more(1);}}/>
        <small>共 {shown.length} 条</small>
      </div>
      <div className="word-grid word-heading"><strong>模块与来源</strong><strong>简体中文</strong>
        <strong>English</strong><strong>校对结果</strong><strong>操作</strong></div>
      {shown.slice(0,page*60).map(row=><article className="word-grid" key={row.key} data-testid="word-row" data-key={row.key}>
        <div><small>{row.area}</small><strong>{row.label}</strong>
          {!row.missing && <button onClick={()=>jump(row)}>原对象</button>}</div>
        <p>{row.words.zh||'缺中文'}{row.words.zh!==row.resolved.zh && <small>{row.resolved.zh}</small>}</p>
        <p lang="en">{row.words.en||'缺英文'}{row.words.en!==row.resolved.en && <small>{row.resolved.en}</small>}</p>
        <div><Status row={row}/></div>
        <div>
          <button onClick={()=>open({target:row.key})}>校对</button>
          <button disabled={pending||!!row.issues.length} onClick={()=>open({target:row.key,preview:true})}>T3 预览</button>
        </div>
      </article>)}
      {!shown.length && <p className="muted">没有符合条件的条目。</p>}
      {shown.length>page*60 && <button onClick={()=>more(page+1)}>显示更多</button>}
    </div>
  </section>;
}

function Editor({p,row,related,open,apply,pending}:Pick<Props,'p'|'open'|'apply'|'pending'>&{row:WordRow;related:WordRow[]}) {
  const [words,set]=useState(row.words);
  const [error,report]=useState('');
  const [phrase,choose]=useState(false);
  const dirty=words.en!==row.words.en || words.zh!==row.words.zh;
  const source=p.sources.records.find(r=>r.owner===row.owner && !r.field);
  function save(mode:'draft'|'confirm'|'reset') {
    try {
      const q=mode==='reset'?resetWording(p,row.key):editWording(p,row.key,words,mode==='draft'&&phrase?'phrase':mode);
      apply(()=>q);
      open(undefined);
    } catch(e){report(String(e));}
  }
  return <Sheet title="T1 · 就地编辑" onClose={()=>open(undefined)}>
    <div className="row">
      <div className="grow"><small>{row.area} · {row.owner}</small><h3>{row.label}</h3></div>
      <Status row={row}/>
    </div>
    {related.length>1 && <label>关联文案
      <select disabled={dirty} value={row.key} onChange={e=>open({target:e.target.value})}>
        {related.map(r=><option key={r.key} value={r.key}>{r.area} · {r.label}</option>)}
      </select>
    </label>}
    <div className="word-pair">
      {(['zh','en'] as const).map(lang=><label key={lang}>{lang==='zh'?'中文文案':'英文文案'}
        <textarea rows={3} maxLength={512} value={words[lang]} lang={lang} disabled={row.missing}
          onChange={e=>{set({...words,[lang]:e.target.value});choose(false);report('');}}/>
      </label>)}
    </div>
    {Object.keys(row.params).length>0 && <div className="row">
      <strong>共同参数</strong>
      {Object.entries(row.params).map(([key,v])=><span key={key} className="chip">
        {'{'+key+'}'} · {v.zh}{v.zh===v.en?'':' / '+v.en}</span>)}
    </div>}
    <small>保留实物印字与编号。两侧使用相同的参数，时间以毫秒计。只改一侧请先存为待核对。</small>
    <label>离线短语
      <select disabled={row.missing} value="" onChange={e=>{
        const pick:Words=phraseBook[Number(e.target.value)]!;
        set(pick);choose(true);report('');
      }}>
        <option disabled value="">选取候选，核对后应用</option>
        {phraseBook.map((v,i)=><option key={i} value={i}>{v.zh} · {v.en}</option>)}
      </select>
    </label>
    <details><summary>查看来源与默认文案</summary>
      <p>{row.source} · {source?.locator} · {source?.version}</p>
      <p>{row.template.zh}</p><p lang="en">{row.template.en}</p>
    </details>
    {error && <p role="alert" className="order-issue">{error}</p>}
    <div className="row sheet-actions">
      {row.custom && <button onClick={()=>save('reset')}>{row.missing?'移除失效文案':'恢复默认'}</button>}
      <button disabled={pending||dirty||!!row.issues.length} onClick={()=>open({target:row.key,preview:true})}>T3 预览</button>
      <button disabled={row.missing} onClick={()=>save('draft')}>存为待核对</button>
      <button disabled={row.missing} className="primary" onClick={()=>save('confirm')}>确认双语</button>
    </div>
  </Sheet>;
}

const widths={'三栏':1366,'窄屏':390,'放大 150%':854};
function Preview({p,version,row,open,rows}:Pick<Props,'p'|'open'|'version'>&{row:WordRow;rows:WordRow[]}) {
  const [trial,show]=useState<Trial>();
  const [ready,start]=useState(false);
  const [point,read]=useState(row.key);
  const [error,stop]=useState('');
  const [size,resize]=useState<keyof typeof widths>('三栏');
  const receive=useCallback((reply:ObservationReply)=>{
    start(true);
    if(reply.pointed) read(reply.pointed);
  },[]);
  const target=rows.find(r=>r.key===point)??row;
  useEffect(()=>{
    let active=true;
    void makeTrial(p,version,{key:row.key,flow:row.flow}).then(t=>{if(active)show(t);},e=>{if(active)stop(String(e));});
    return ()=>{active=false;};
  },[p,version,row.key,row.flow]);
  return <Sheet title="T3 · 客户视图" onClose={()=>open(undefined)}>
    <div className="row word-strip">
      {Object.keys(widths).map(k=><button key={k} aria-pressed={size===k}
        onClick={()=>resize(k as keyof typeof widths)}>{k}</button>)}
      <small className="grow">{row.flow?'单流程试演':'订单试演'} · 点击播放器文字后反查。动态提示需运行到对应时刻。</small>
      <button onClick={()=>open({target:target.key})}>反查 · {target.area} · {target.label}</button>
    </div>
    {error?<p role="alert" className="order-issue">{error}</p>:<div className="word-stage" data-zoomed={size==='放大 150%'}>
      {trial?<div style={{width:widths[size],zoom:size==='放大 150%'?1.5:1}}>
        <TrialFrame trial={trial} output={null} ready={ready} receive={receive} stop={stop}/>
      </div>:<p>正在装载播放器…</p>}
    </div>}
  </Sheet>;
}

export function WordPanel(props:Props) {
  const {p,intent,open,table}=props;
  const rows=useMemo(()=>wordCatalog(p),[p]);
  const owner=intent?.target;
  const mount=p.devices.buttons.find(b=>b.mountId===owner);
  const row=rows.find(r=>r.key===owner || r.owner===owner || r.owner===mount?.id && r.field==='location') ??
    rows.find(r=>r.owner===p.order.id && r.field===(p.rules.logic.some(r=>r.id===owner)?'permission':'name'))!;
  const related=rows.filter(r=>r.owner===row.owner || row.step && r.step===row.step ||
    p.scenarios.scenes.some(s=>s.id===r.owner && s.buttons.includes(row.owner)));
  return <>
    {table && <Table {...props} rows={rows}/>}
    {intent && (intent.preview?<Preview {...props} row={row} rows={rows}/>:
      <Editor key={row.key} p={p} row={row} related={related} open={open} apply={props.apply} pending={props.pending}/>)}
  </>;
}
