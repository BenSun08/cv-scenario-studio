import React,{useReducer,useRef,useEffect,useLayoutEffect} from 'react'
import {createRoot} from 'react-dom/client'
import {I,Keycap} from './art.jsx'
import {attachVehicle} from './vehicle.js'
import {newSession,tick,step,flows,related,active,current,command} from './flows.js'
import {format,m,parts,languages} from './messages.js'
import {order,initialLanguage,doorState,doorList,activeRequests,holds,lampNames,scenes,tabs,getScene,sceneTitle,timeText,rule,response,lit,stop,light,sounding,secs} from './order.js'
import wav from '../../src/assets/buzzer.wav?inline'
const a=newSession()
const ui={language:initialLanguage,view:'3d',inside:false,tab:0,large:'',mute:false,blocked:false,flat:false,details:false,zoomDoor:0}
const t=(key,...args)=>format(ui.language,key,...args)
function chooseLanguage(language){
 ui.language=language
 document.documentElement.lang=language
 document.title=t('pageTitle')
 // Repaint only. Do not dispatch a vehicle command, reset the demo clock or replay audio.
 redo()
}
const ac=new Audio(wav)
ac.loop=true;ac.volume=.25
let noisy=false,lastTone=null,redo=()=>{},motor
let lastWall=performance.now(),pending=0,lastFrame=lastWall,flash=null
const locked=()=>a.mode==='auto'||a.mode==='done'||a.paused
const scene=()=>getScene(a.w.scene)
const goal=()=>a.mode==='guide'?step(a):null
const mark=key=>goal()?.action===key||goal()?.anyDoor&&key.startsWith('door:')
const wantDoor=()=>goal()?.anyDoor?-1:goal()?.action?.startsWith('door:')?+step(a).action.split(':')[1]:0
const cn=(...items)=>items.filter(Boolean).join(' ')
function audio(){
 const on=!ui.mute&&!a.paused&&sounding(a.w)
 if(noisy===on&&(!on||a.w.buzz===lastTone))return
 lastTone=a.w.buzz;noisy=on
 if(!on){ac.pause();return}
 ac.currentTime=(a.w.t-(a.w.buzz.find(b=>a.w.t>=b[0]&&a.w.t<b[1])?.[0]||0))%.5
 ac.play().then(()=>ui.blocked=false).catch(e=>{if(e.name!=='AbortError')ui.blocked=true})
}
function refresh(){audio();redo()}
function advanceTo(now){
 pending+=(now-lastWall)/1000;lastWall=now
 if(pending>60&&a.mode==='auto')a.paused=true
 if(a.paused){pending=0;return}
 pending=Math.min(pending,120)
 while(pending>=.01){tick(a,.01);pending-=.01;if(a.paused){pending=0;break}}
}
// A restarted preset can finish with the same event count as the previous run.
let renderedEvent=null,hadMotion=false
function update(now){
 advanceTo(Math.max(now,lastWall))
 const moving=doorList(a.w).some(d=>d.dir)
 const w=a.w
 const changing=flash||!a.paused&&(active(a)||a.mode==='done'&&a.loop||moving||w.requests.length||w.waiting.length||noisy||w.lastPress&&w.t-w.lastPress.t<.5||doorList(w).some(d=>d.deadline))
 if(now-lastFrame>(moving?32:83)&&(changing||renderedEvent!==w.history[0]||hadMotion)){
  if(flash&&performance.now()>=flash.until)flash=null
  lastFrame=now;refresh()
  renderedEvent=w.history[0];hadMotion=moving
 }
 requestAnimationFrame(update)
}
function hint(text){flash={text,until:performance.now()+3000};refresh()}
function focusButton(){
 if(ui.large==='vehicle'){
  ui.large='buttons';refresh()
  requestAnimationFrame(focusButton)
  return
 }
 const key=document.querySelector('.realKey')
 if(!key)return
 key.focus({preventScroll:true})
 key.scrollIntoView({block:'nearest'})
}
function resetView(){
 ui.inside=false;ui.zoomDoor=0;motor?.tools('reset')
}
function dispatch(cmd){
 advanceTo(performance.now())
 if(['reset','auto','guide','restart','exit','free'].includes(cmd)){
  if(cmd==='reset'){resetView();ui.view=ui.flat?'side':'3d';ui.large='';ui.tab=0}
  if(['auto','guide','restart'].includes(cmd)){
   ui.tab=0;ui.large='';resetView()
  }
  ui.details=false;flash=null
 }
 if(locked()&&/^(power|enable|hold|clear|door:|sensor:|press:|select:)/.test(cmd)){
  return hint(a.mode==='done'?'lockedDone':a.mode==='guide'?'lockedGuide':'lockedAuto')
 }
 if(cmd.startsWith('select:')){
  resetView();flash=null
  if(innerWidth<1000&&!ui.large)requestAnimationFrame(()=>{
   const controls=document.querySelector('.buttons')
   if(controls.getBoundingClientRect().bottom>innerHeight)controls.scrollIntoView({block:'center'})
  })
 }
 if(cmd.startsWith('press:'))flash=null
 command(a,cmd);refresh()
 if(cmd==='clear')hint('resetFeedback')
}
function Btn({icon,label,size,children,onClick,klass='',...props}){
 return <button type="button" className={klass} aria-label={label||undefined} title={label||undefined} onClick={onClick} {...props}>{icon&&<I n={icon} s={size}/>}{children}</button>
}
function Expand({name,title}){
 const open=ui.large===name
 return <Btn icon={open?'compact':'expand'} size={15} label={open?t('restore'):t('expand',t(title))} klass="icon" aria-pressed={open} onClick={e=>{
  const target=e.currentTarget
  if(!ui.large)ui.origin=target
  ui.large=open?'':name;refresh()
  requestAnimationFrame(()=>{if(open)ui.origin?.focus({preventScroll:true});else target.focus({preventScroll:true})})
 }}/>
}
function Title({icon,children}){
 return <h2>{icon&&<I n={icon}/>}{children}</h2>
}
function StepTitle({n,title}){
 const focus=!a.w.scene?1:a.w.lastPress?.group===scene().group?3:2
 return <h2 className="stepTitle"><span className={cn('stepBadge',focus===n&&'highlight')}>{n}</span>{t(title)}</h2>
}
function Header(){
 const mode={free:'free',auto:a.paused?'paused':'auto',guide:'guided',done:'done'}[a.mode]
 return <header><div className="brand flex"><I n="logo" s={25}/><h1>CV Scenario Studio</h1><span>{t('product')}</span></div>
 <div className="flex controls">
  <span className={cn('mode',a.paused&&'amber')}><i/>{t(mode)}</span>
  <div className="languages seg" role="group" aria-label={t('language')}>
   {languages.map(code=><Btn key={code} lang={code} data-language={code} aria-pressed={ui.language===code}
    label={code==='en'?'English':'简体中文'} onClick={()=>chooseLanguage(code)}>{code==='en'?'EN':'中文'}</Btn>)}
  </div>
  <Btn icon={ui.mute?'muted':'sound'} label={t(ui.mute?'unmute':'mute')} onClick={()=>{ui.mute=!ui.mute;refresh()}} klass="icon" aria-pressed={ui.mute}/>
  <Btn icon={document.fullscreenElement?'compact':'expand'} label={t(document.fullscreenElement?'exitFull':'fullscreen')} klass="icon full" onClick={()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>hint('noFull'))}}/>
  <Btn icon="reset" size={15} onClick={()=>dispatch('reset')}>{t('reset')}</Btn>
 </div></header>
}
function Switch({name,on,cmd,children}){
 return <button className={cn('switch',mark(cmd)&&'guide')} role="switch" aria-checked={on} aria-label={name} onClick={()=>dispatch(cmd)}>
  <span>{name}</span><span className="push">{children|| (on?'ON':'OFF')}</span><i/>
 </button>
}
function Conditions({w}){
 return <section className="card order">
  <div className="row"><strong>{order.id}</strong><I n="bus" s={21}/></div>
  <p>{t('model')}</p>
  <div className="switches">
   <Switch name={t('power')} on={w.power} cmd="power"/>
   <Switch name={t('enable')} on={w.enabled} cmd="enable"/>
   <Switch name={t('hold')} on={w.hold} cmd="hold"/>
  </div>
 </section>
}
function Requests({w}){
 const items=activeRequests(w)
 return <section className="card requests">
  <div className="row"><Title icon="pulse">{t('active')} <em>{items.length}</em></Title><Btn klass="thin" label={t('clearLabel')} onClick={()=>dispatch('clear')}>{t('clear')}</Btn></div>
  <div className="requestList scroll">
   {!items.length&&<div className="emptySmall">{t('empty')}</div>}
   {items.map(r=><button className={cn('req',r.door&&'amber')} key={r.group} onClick={()=>dispatch('select:'+r.id)} title={t(parts('locate',sceneTitle(r)))}>
    <I n={r.icon} s={16}/><span>{r.door?t(parts(r.name,'pending')):r.group===5?t('shared'):t(sceneTitle(r))}</span>
    <time>{r.until!=null?t('remaining',secs(r.until-w.t)):secs(w.t-r.at)}</time>
   </button>)}
  </div>
 </section>
}
function Doors({w}){
 return <section className="card doors"><div className="row"><Title icon="door">{t('doors')}</Title><small>{t('openCount',doorList(w).filter(d=>d.position===1).length)}</small></div>
  <div className="doorList scroll">{doorList(w).map(d=>{
   const label=t('door',d.n), name='door:'+d.n
   const open=d.dir===1||!d.dir&&d.position>.5
   const hold=holds(w,d)
   const detail=!w.power?t('offPower'):d.deadline?t('countdown',secs(d.deadline-w.t)):hold.length?hold.map(item=>t(item)).join(' + '):d.position===1?t('manualClose'):''
   return <div className={cn('doorRow',d.sensor&&'sensor')} key={d.n}>
    <button className={cn('switch',mark(name)&&'guide')} role="switch" aria-checked={open} aria-label={label} onClick={()=>dispatch(name)}>
     <I n={d.position>0?'open':'door'} s={17}/>{label}<span className={cn('push',!!d.dir&&'cyan')}>{t(doorState(d))}{!!d.dir?' '+Math.round(d.position*100)+'%':''}</span><i/>
    </button>
    {!!d.dir&&<div className="thinbar"><i style={{width:d.position*100+'%'}}/></div>}
    {d.sensor&&<div className="row sensors">
     <small className={cn(hold.length>0?'amber':d.deadline&&'cyan')} title={detail||t('hasSensor')}>{detail||t('sensor')}</small>
     <Btn size={13} icon={d.blocked?'check':'signal'} aria-label={t(d.blocked?'unblockLabel':'blockLabel',d.n)} klass={cn('thin',d.blocked&&'danger',mark('sensor:'+d.n)&&'guide')} aria-pressed={d.blocked} onClick={()=>dispatch('sensor:'+d.n)}>{t(d.blocked?'release':'obstruct')}</Btn>
    </div>}
   </div>
  })}</div>
 </section>
}
function Vehicle({w,s}){
 const root=useRef()
 useLayoutEffect(()=>{
  motor=attachVehicle(root.current,()=>({w:a.w,view:ui.view,want:wantDoor(),scene:scene()}),dispatch,()=>{
   ui.flat=true;ui.view='side';ui.inside=false;hint('no3d')
  })
  return ()=>motor.stop()
 },[])
 function tool(id){
  if(typeof id==='number')ui.zoomDoor=id
  if(id==='inside')ui.zoomDoor=0
  ui.inside=motor?.tools(id);refresh()
 }
 return <section className="card vehicle" ref={root}>
  <canvas className="model" aria-label={t('canvas')}/>
  <canvas className="flat" hidden aria-label={t('flatCanvas')}/>
  <div className="overlay">
   {doorList(w).map(d=><button className={cn('pin',d.blocked?'blocked':d.position>0?'opened':'',mark('door:'+d.n)&&'guide')} key={d.n} data-pin={d.n}
    aria-label={t('modelDoor',d.n,t(doorState(d)))}
    title={t(ui.view==='3d'?'toggleDoor':'inspectDoor',d.n)}
    onClick={()=>ui.view==='3d'?dispatch('door:'+d.n):hint(parts(m('door',d.n),doorState(d),'useSwitches'))}>
    {t('pin',d.n)}
    <span className="pinStatus">{t(parts(d.dir?m(d.dir>0?'pinOpening':'pinClosing',Math.round(d.position*100)):d.blocked?'pinBlocked':d.deadline?m('pinTime',secs(d.deadline-w.t)):d.position>=1?'pinOpen':d.position?'pinStop':null,
     d.position===1&&w.hold&&d.n===2&&'pinHold'))}</span>
   </button>)}
   {stop(w)&&<div className="cab">STOP</div>}
   {s&&<button className={cn('point',light(w,s))} data-point="0" title={t('locateButton',t(s.button.label))} aria-label={t('locateButton',t(s.button.label))} onClick={focusButton}><I n="pin" s={19}/></button>}
  </div>
  <div className="row stageTop"><div className="seg">
   {[['3d','view3d'],['side','side'],['top','top']].map(([id,title])=><Btn key={id} disabled={id==='3d'&&ui.flat} aria-pressed={ui.view===id} onClick={()=>{ui.view=id;refresh()}}>{t(title)}</Btn>)}
  </div>
  <div className="flex mini">{ui.view==='3d'&&<>
    <select className="camera" value={ui.zoomDoor} aria-label={t('camera')} title={t('camera')} onChange={e=>tool(Number(e.target.value))}>
     <option value="0">{t('whole')}</option>
     {doorList(w).map(d=><option key={d.n} value={d.n}>{t('door',d.n)}</option>)}
    </select>
    <Btn klass="icon insideView" aria-pressed={ui.inside} icon="top" label={t(ui.inside?'exterior':'interior')} onClick={()=>tool('inside')}><span>{t(ui.inside?'exterior':'interior')}</span></Btn>
    <Btn klass="icon" icon="minus" label={t('zoomOut')} onClick={()=>tool('out')}/>
    <Btn klass="icon" icon="plus" label={t('zoomIn')} onClick={()=>tool('in')}/>
    <Btn klass="icon" icon="focus" label={t('resetCamera')} onClick={()=>{resetView();refresh()}}/>
  </>}<Expand name="vehicle" title="vehicle"/></div></div>
  <div className="stageBottom row">
   <small className="flex"><I n={ui.view==='3d'?'orbit':'info'} s={15}/>{t(ui.view==='3d'?'drag':ui.flat?'only2d':'flatHelp')}</small>
   {s&&<small className="flex cyan"><I n="pin" s={14}/>{t('markerHint')}</small>}
  </div>
 </section>
}
function Response({s,w}){
 const {text,kind}=response(w,s)
 return <div className={cn('response',kind)}>
  <I n={kind==='warn'?'error':kind==='ok'?'check':'pulse'} s={18}/>
  <span role="status" aria-live={w.waiting.some(r=>r.group===s.group)||w.doors[s.door]?.deadline?'off':'polite'} aria-atomic="true">{t(text)}</span>
 </div>
}
function Controls({s,w}){
 const color=s&&light(w,s)
 const down=s&&w.lastPress?.scene===s.id&&w.t-w.lastPress.t<.25
 const action=s&&(s.door?t('pressOpen',s.door):t(s.tab===1?'pressBoard':'pressStop'))
 return <section className="card buttons">
  <div className="row">
   <StepTitle n={2} title="pressStep"/>
   <Expand name="buttons" title="keys"/>
  </div>
  {!s?<button className="waitingBox" onClick={()=>{
    const option=document.querySelector('.sceneOpt')
    option?.focus()
    option?.scrollIntoView({block:'nearest'})
   }}>
   <span className="waitGlyph"><I n="hand" s={26}/></span>
   <span><b>{t('prompt')}</b><small>{t('promptHelp')}</small></span>
   <I n="arrow" s={21}/>
  </button>:<>
   <div className="buttonDetail">
    <button key={s.group} className={cn('realKey',goal()?.scene===s.id&&!a.observing&&'guide',down&&'pressed')} data-key="0"
     aria-label={action+' · '+t(s.button.label)+' · '+t(color)} onClick={()=>dispatch('press:0')}>
     <Keycap pic={s.pic} mount={s.button.mount} light={color}/>
    </button>
    <div className="caption">
     <div className="row"><b>{action}</b><span className={cn('lightText',color)}><i className="dot"/>{t(color)}</span></div>
     <div className="location"><I n="pin" s={15}/>{t(s.door?parts(s.name,s.button.label):s.button.label)}</div>
     <div className="rule">{s.door&&<strong>{t('config')} · </strong>}{t(rule(s,w))}</div>
    </div>
   </div>
   <Response s={s} w={w}/>
  </>}
 </section>
}
function Dashboard({w}){
 return <section className="card dashboard"><StepTitle n={3} title="observe"/><Expand name="dashboard" title="instruments"/>
  <div className="cluster"><h3>{t('lamps')}</h3><div>{Object.entries(lampNames).map(([key,name])=>
    <div className={cn('lamp',lit(w,key)&&'lit')} key={key}><I n={key} s={24}/><small>{t(name)}{lit(w,key)?' · '+t('lit'):''}</small></div>)}</div></div>
  <div className={cn('buzzer',sounding(w)&&'lit')}><h3>{t('buzzer')}</h3><I n={ui.mute?'muted':'sound'} s={24}/><small>{t(sounding(w)?a.paused?'soundPaused':ui.mute?'muted':'ringing':'silent')}</small></div>
  <div className="driver"><h3>{t('driver')}</h3><strong className={stop(w)?'on':''}>STOP</strong><small>{t(stop(w)?'stopLit':'stopDark')}</small></div>
 </section>
}
function Scenes({w}){
 return <section className={cn('card scenes',!w.scene&&'firstStep')}>
  <div className="row"><StepTitle n={1} title="pick"/><small>{t('sceneCount',scenes.length)}</small></div>
  <div className="seg">{tabs.map((name,i)=><Btn key={i} aria-pressed={w.tab===i} onClick={()=>{
   if(locked())return hint('lockedScene')
   if(w.tab!==i){w.tab=i;w.scene=null;refresh()}
  }}>{t(name)}</Btn>)}</div>
  <div className="sceneList">{scenes.filter(s=>s.tab===w.tab).map(s=>{
   const requested=activeRequests(w).some(r=>r.group===s.group)
   return <Btn key={s.id} icon={s.icon} size={16} klass={cn('sceneOpt',goal()?.scene===s.id&&w.scene!==s.id&&'guide',requested&&'withReq')} aria-pressed={s.id===w.scene} onClick={()=>dispatch('select:'+s.id)} data-scene={s.id}><span>{t(s.name)}</span>{requested&&<span className="requestTick" title={t('activeSignal')}><I n="check" s={14}/></span>}</Btn>
  })}</div>
 </section>
}
function Log({w}){
 return <div className="log scroll">
 {w.history.map(e=><article key={e.key} className={e.kind}><time>{timeText(e.at)}</time><div><b>{t(e.title)}</b><p>{t(e.text)}</p></div></article>)}
 </div>
}
function Comparison({expected,actual}){
 return <div className="comparison">
  <p><strong>{t('expected')}</strong> {t(expected)}</p>
  <p><strong>{t('actual')}</strong> {t(actual)}</p>
 </div>
}
function Player({w}){
 const automatic=a.mode==='auto'
 const pause=a.paused
 return <div className="player">
  <div className="row"><b>{t(current(a).name)}</b><time>{Math.min(a.index+1,current(a).steps.length)}/{current(a).steps.length} · {timeText(w.t)}</time></div>
  <div className="thinbar"><i style={{width:100*a.index/current(a).steps.length+'%'}}/></div>
  <div className="flex playActions">
   {automatic&&!a.fault&&<Btn icon={pause?'play':'pause'} klass="primary" onClick={()=>dispatch(pause?'resume':'pause')}>{t(pause?'resume':'pause')}</Btn>}
   {automatic&&<Btn onClick={()=>dispatch('free')}>{t('take')}</Btn>}
   <Btn label={t('restart')} icon="reset" onClick={()=>dispatch('restart')}>{automatic?'':t('restart')}</Btn>
   <Btn label={t('exit')} icon="close" onClick={()=>dispatch('exit')}>{automatic?'':t('exit')}</Btn>
  </div>
  {a.fault?<div className="warning"><b>{t(a.fault==='diff'?'mismatch':'timeout')}</b><Comparison expected={step(a).need} actual={a.notice}/>
   <div className="flex mini">{a.fault==='timeout'?<>
    <Btn onClick={()=>dispatch('retry')}>{t('retryWait')}</Btn><Btn onClick={()=>dispatch('skip')}>{t('skip')}</Btn>
   </>:<><Btn onClick={()=>dispatch('retry')}>{t('retry')}</Btn><Btn onClick={()=>dispatch('resume')}>{t('keep')}</Btn></>}</div>
  </div>:a.notice&&<p className="amber">{t(a.notice)}</p>}
 </div>
}
function Steps({w}){
 const ref=useRef()
 const f=current(a)
 useLayoutEffect(()=>{
  const list=ref.current
  if(list&&active(a)){
   const item=list.children[a.index]
   if(item)list.scrollTop=Math.max(0,item.offsetTop-10)
  }else if(list)list.scrollTop=0
 },[a.index,a.choice,a.mode,ui.language])
 return <ol className="steps scroll" ref={ref}>
  {f.steps.map((s,i)=>{
   const done=a.results[i],now=active(a)&&a.index===i
   const expected=t(s.need)
   const how=s.action==='wait'?t('limit',s.limit):s.when?t('whenClosing'):a.mode==='guide'?'':t('autoDelay',s.delay)
   return <li key={i} className={cn(now&&'now',done?.result,now&&a.fault&&'diff')}>
    <span className="num">{done?.result==='ok'?<I n="check" s={14}/>:done||now&&a.fault?'!':i+1}</span>
    <div><b>{t(s.title)}</b><p>{expected}</p>
     {done?.detail&&<p className="amber">{t('actual')} · {t(done.detail)}</p>}
     {now&&a.observing?<small className="cyan">{t('watching')} · {secs(a.observing.until-w.t)}</small>:
     now&&s.when&&a.ready==null?<small className="cyan">{t('untilClosing')}</small>:
     now&&s.action==='wait'&&<small className="cyan">{t('waiting')} · {secs(w.t-a.since)}</small>}
    </div>
    <small>{done?timeText(done.at):now&&!a.fault&&a.mode==='auto'&&a.ready!=null&&s.action!=='wait'&&!a.observing?secs(s.delay-(w.t-a.ready)):how}</small>
   </li>
  })}
 </ol>
}
function Finish({w}){
 const count=kind=>a.results.filter(r=>r.result===kind).length
 const diff=count('diff')+count('timeout')
 return <div className="finish scroll">
  <div className="row"><Title icon="check">{t('done')}</Title><small>{t('round',a.round,a.completed)}</small></div>
  <p>{t(current(a).name)} · {t('stepCount',a.results.length)} · {timeText(a.ended)}</p>
  <div className="stats">{[['ok','passed'],['diff','mismatch'],['timeout','timeout']].map(([key,name])=><span key={key}><strong>{count(key)}</strong>{t(name)}</span>)}</div>
  {a.loop&&a.auto&&<p className="cyan">{t('looping',secs(4-w.t+a.ended))} <Btn klass="thin" onClick={()=>{a.loop=false;refresh()}}>{t('stopLoop')}</Btn></p>}
  <div className="playActions flex">
   <Btn klass="primary" onClick={()=>dispatch('restart')}>{t(a.auto?'replay':'restart')}</Btn>
   <Btn onClick={()=>dispatch('free')}>{t('free')}</Btn>
   <Btn onClick={()=>{dispatch('free');ui.tab=0;requestAnimationFrame(()=>document.querySelector('.flowSelect')?.focus())}}>{t('other')}</Btn>
   {diff>0&&<Btn onClick={()=>{ui.details=!ui.details;refresh()}}>{t(ui.details?'hideDiff':'viewDiff')}</Btn>}
  </div>
  {ui.details&&a.results.map((r,i)=>r.detail&&<div key={i} className="resultDetail"><b>{i+1} · {t(current(a).steps[i].title)}</b><Comparison expected={current(a).steps[i].need} actual={r.detail}/></div>)}
 </div>
}
function Guide({w}){
 const f=current(a)
 const suggested=related(w.scene)
 function chooseFlow(f){a.choice=flows.indexOf(f);a.results=[];refresh()}
 return <section className="card guidePanel">
  <div className="row tabRow">
   <div className="flex tabs">{['guide','history'].map((name,i)=><Btn key={i} aria-pressed={ui.tab===i} onClick={()=>{ui.tab=i;refresh()}}>{t(name)}</Btn>)}</div>
   <Expand name="guide" title={ui.tab?'history':'guide'}/>
  </div>
  {ui.large==='guide'&&<div className="summary">{order.id} · {t(w.power?'powerOn':'powerOff')} · {t('enabled')} {w.enabled?'ON':'OFF'} · {t('held')} {w.hold?'ON':'OFF'}<br/>{doorList(w).map(d=>t('pin',d.n)+' '+t(doorState(d))).join('　')} · {t('summary',activeRequests(w).length)} · STOP {t(stop(w)?'lit':'unlit')}</div>}
  {active(a)&&<Player w={w}/>}
  {a.mode==='done'&&ui.tab===1&&<div className="row"><Btn onClick={()=>{ui.tab=0;refresh()}}>{t('results')}</Btn><Btn onClick={()=>dispatch('free')}>{t('free')}</Btn></div>}
  {ui.tab===1?<Log w={w}/>:a.mode==='done'?<Finish w={w}/>:<>
   {a.mode==='free'&&<>
    <div className="row flowChoice">
     <select aria-label={t('chooseFlow')} className="flowSelect" value={a.choice} onChange={e=>chooseFlow(flows[Number(e.target.value)])}>
      {flows.map((fl,i)=><option key={i} value={i}>{t(fl.name)}</option>)}
     </select>
     <Btn icon="loop" label={t(a.loop?'loopOff':'loopOn')} klass="icon" aria-pressed={a.loop} onClick={()=>{a.loop=!a.loop;refresh()}}>{t('loop')}</Btn>
    </div>
    <small className="intro">{t(f.intro)}</small>
    {suggested&&suggested!==f&&<Btn klass="suggestion" icon="arrow" size={14} onClick={()=>chooseFlow(suggested)}>{t('related')} · {t(suggested.name)}</Btn>}
    <small className="resetHint"><I n="reset" s={13}/>{t('resetHint')}</small>
    <div className="start flex"><Btn icon="list" onClick={()=>dispatch('guide')}>{t('start')}</Btn>
    <Btn icon="play" klass="primary" onClick={()=>dispatch('auto')}>{t('play')}</Btn></div>
   </>}
   <Steps w={w}/>
  </>}
 </section>
}
function App(){
 const [,bump]=useReducer(x=>x+1,0);redo=bump
 const w=a.w,s=scene(),info=flash&&performance.now()<flash.until?flash.text:null
 useEffect(()=>{
  requestAnimationFrame(update)
  function key(e){
   if(e.key==='Escape'&&ui.large){ui.large='';refresh();requestAnimationFrame(()=>ui.origin?.focus())}
  }
  document.addEventListener('keydown',key)
  document.addEventListener('fullscreenchange',refresh)
  document.addEventListener('visibilitychange',()=>{
   if(document.hidden&&a.mode==='auto'&&!a.paused){a.paused=true;hint('background')}
  })
 },[])
 const title={vehicle:'vehicleTitle',buttons:'keyTitle',dashboard:'dashTitle',guide:ui.tab?'history':'guide'}[ui.large]
 return <div className={'app '+(ui.large?'enlarged big-'+ui.large:'')}>
  <Header/>
  {ui.large&&<div className="magnify row"><b>{t(title)}</b><div className="flex">{ui.large!=='guide'&&a.mode==='auto'&&<>
   {!a.fault?<Btn icon={a.paused?'play':'pause'} onClick={()=>dispatch(a.paused?'resume':'pause')}>{t(a.paused?'resume':'pause')}</Btn>:<Btn klass="amber" onClick={()=>{ui.large='';ui.tab=0;refresh()}}>{t(a.fault==='diff'?'viewDiff':'timeout')}</Btn>}
   <Btn onClick={()=>dispatch('free')}>{t('take')}</Btn>
  </>}{ui.large!=='guide'&&a.mode==='done'&&<Btn onClick={()=>{ui.large='';ui.tab=0;refresh()}}>{t('results')}</Btn>}<Btn icon="compact" onClick={()=>{ui.large='';refresh()}}>{t('restore')} · Esc</Btn></div></div>}
  {s&&!ui.large&&<div className="mobileStatus">
   <button onClick={()=>document.querySelector('.buttons')?.scrollIntoView({block:'center'})}>
    <I n={s.icon}/><b>{t(s.name)}</b><span className={light(w,s)}>{t(light(w,s))}</span>
    {stop(w)&&<strong className="red">STOP</strong>}
    {sounding(w)&&<I n={ui.mute?'muted':'sound'} s={15}/>}
   </button>
   <Response s={s} w={w}/>
  </div>}
  <main>
   <aside className="left"><Conditions w={w}/><Requests w={w}/><Doors w={w}/></aside>
   <div className="center"><Vehicle w={w} s={s}/><Controls w={w} s={s}/><Dashboard w={w}/></div>
   <aside className="right"><Scenes w={w}/><Guide w={w}/></aside>
  </main>
  <footer className="row"><small className={cn('flex',(ui.blocked||!w.power)&&'amber')}><i className="dot"/>{ui.blocked?t('audioBlocked'):!w.power?t('powerFooter'):a.loop&&a.mode==='auto'?t('loopFooter',a.round,a.completed):t('offline')}</small></footer>
  {info&&<div className="toast" role="status">{t(info)}</div>}
 </div>
}
createRoot(document.getElementById('app')).render(<App/>)
