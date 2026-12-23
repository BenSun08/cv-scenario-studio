// Isolated adaptation of A1 for the export experiment.
import {m,parts,list,catalog} from '../customer-demo-a/messages.js'
import {order,vehicle} from './payload.js'
export {order}
export const initialLanguage = order.language
export const doorX=[0,...vehicle.layout.sections.flatMap(s=>s.doors.map(d=>d.x))]
const count=doorX.length-1
const pair=(en,zh)=>({en,'zh-CN':zh})
// In the shared A1 view, the sensor line also uses this label on the
// first closing frame (opening still 100%). Only the rule knows the mode.
catalog.manualRequired=catalog.manualClose
catalog.manualClose=pair('No active countdown','当前无倒计时')
catalog.pinClosing=pair('↘ {0}% open','关门 · 开度 {0}%')
if(count===2) catalog.model=pair('12 m solo bus · 2 doors','12 m · 单节两门客车')
catalog.openCount=pair(`{0} / ${count} open`,`{0} / ${count} 已开`)
if(!order.service) {
 catalog.initial=pair('Doors closed · Ignition on','所有门关闭 · 已上电')
 catalog.stopIntro=pair('Doors closed','所有门关闭')
}
const t=order.delay
if(t){
 catalog.closeAfter=pair(`Auto-close delay ${t} s`,`自动关门延时 ${t} 秒`)
 catalog.restarted=pair(`Closing in ${t} s`,`重新计时 · ${t} 秒后自动关门`)
 catalog.holdTime=catalog.restartTime=pair(`Countdown restarted for ${t} s`,`重新计时 ${t} 秒`)
 catalog.timerStart=pair(`${t} s countdown started`,`开始 ${t} 秒自动关门倒计时`)
}
catalog.expectedClose=pair('Closing starts after {0} s.','{0} 秒后开始关门')
const closeSeconds=2
const location=(x,label,mount)=>({x,label,mount,side:.72})
function entry(id,name,icon,button,extra={}){
 return {id,name,icon,pic:icon,tab:0,stops:true,clear:2,repeat:'ignore',group:id,button,...extra}
}
function serviceScene(id,n,out){
 const name=m(out?'outside':'inside',n)
 const type=out?(n===2?'panel':'skin'):(n===2?'rail':'wall')
 const x=doorX[n]+(out?(n===2?-.18:-.92):-.77)
 return entry(id,name,'door',location(x,type,out?'outer '+type:type),
  {tab:2,door:n,out,pic:'stop',memory:n===3?8:0,stops:false})
}
export const scenes=[
 entry(1,'frontStop','bell',location(2.2,'frontRail','rail'),{pic:'stop',clear:0})
]
if(order.multi){
 scenes.push(entry(2,'wheelchairOff','chair',location(5.3,'accessibleRail','rail'),{twice:true}))
 if(count===4)scenes.push(entry(11,'rearStop','bell',location(13.4,'rearWall','wall'),{pic:'stop',clear:3,repeat:'both'}))
}
if(order.service){
 for(const n of count===2?[2]:[2,3])scenes.push(serviceScene(n===2?6:7,n,true),serviceScene(n===2?8:9,n,false))
}
export const getScene=id=>scenes.find(s=>s.id===id)
export const sceneTitle=s=>m(['offRequest','onRequest','serviceRequest'][s.tab],m(s.name))
export const lampNames={bell:'lampBell',cane:'lampPriority',stroller:'lampStroller',chair:'lampChair'}
export const tabs=order.service?['alight',,'service']:['alight']
// Configuration describes the button. Live feedback follows the actual door or request.
export function rule(s,w){
 if(s.door){
  const d=w.doors[s.door]
  const closed=doorState(d)==='closed'
  const auto=order.delay&&d.sensor&&(closed||d.auto)
  return parts(s.memory?m('remember',s.memory):'discard',
    !auto?'manualRequired':!holds(w,d).length&&'closeAfter')
 }
 return parts(s.clear?m('clearDoor',s.clear):'clearAny',s.repeat)
}
const info=(text,kind='info')=>({text,kind})
export function response(w,s){
 if(!w.power)return info('needPower','warn')
 if(!s)return info('prompt')
 const last=w.presses[s.group]
 if(!s.door){
  const req=w.requests.find(r=>r.group===s.group)
  if(!req)return info(last?'endedRequest':'readyButton')
  if(last?.repeat)return info(last.repeat,'warn')
  const msg=s.stops?'notified':'boardAccepted'
  return info(req.until?parts(msg,m('remaining',secs(req.until-w.t))):msg,'ok')
 }
 const d=w.doors[s.door], name=m('door',d.n)
 const pending=w.waiting.find(r=>r.group===s.group)
 if(pending)return info(m('storedLive',secs(pending.until-w.t),d.n),'warn')
 if(d.dir===1)return info(parts(name,d.reopening?'obstructionReopen':d.source==='manual'?'openManual':'opening'),'ok')
 if(d.dir===-1)return info(parts(name,'closing'),'ok')
 if(d.position===1){
  const reasons=holds(w,d)
  if(reasons.length)return info(parts(name,'heldOpen',list(reasons)),'warn')
  if(d.deadline!=null)return info(parts(name,m('countdown',secs(d.deadline-w.t))),'ok')
  return info(parts(name,d.source==='manual'?'manualOpened':'manualRequired'))
 }
 if(last?.expired)return info(w.enabled?'expiredRetry':'storedExpired','warn')
 if(!w.enabled)return info(last?.discarded?'tryAgain':s.memory?m('canStore',s.memory):'needEnable','warn')
 if(d.position>0)return info(parts(name,'stopped','openReady'))
 return info(last?.discarded?'enabledRetry':'openReady')
}
export const timeText=t=>[Math.floor(t/60),Math.floor(t%60)].map(v=>String(v).padStart(2,'0')).join(':')+'.'+Math.floor((t+.00001)*10)%10
export const secs=x=>Math.max(0,x).toFixed(1)+' s'
export function initial(){
 return {t:0,power:true,enabled:false,hold:false,scene:null,tab:0,requests:[],waiting:[],
   doors:[null,...doorX.slice(1).map((x,i)=>({n:i+1,x,sensor:order.sensors.includes(i+1),blocked:false,position:0,dir:0,deadline:null,source:'',auto:false}))],
   buzz:[],toneBatches:0,activations:0,lastPress:null,presses:{},history:[],serial:0}
}
export const doorList=w=>w.doors.slice(1)
export const activeRequests=w=>[...w.requests,...w.waiting]
export const lit=(w,i)=>w.requests.some(r=>r.icon===i)
export const stop=w=>w.requests.some(r=>r.stops)
export const sounding=w=>w.buzz.some(([a,b])=>a<=w.t&&w.t<b)
export const holds=(w,d)=>[d.n===2&&w.hold?'strollerHeld':'',d.blocked?'blocked':''].filter(Boolean)
export function doorState(d){
 return d.dir>0?'opening':d.dir<0?'closing':d.position===1?'opened':d.position===0?'closed':'stopped'
}
export function light(w,s){
 if(!w.power)return 'off'
 if(s.door){
  if(w.waiting.some(r=>r.group===s.group)||w.doors[s.door].position>0||w.doors[s.door].dir>0)return 'red'
  return w.enabled?'green':'off'
 }
 if(w.requests.some(r=>r.group===s.group))return 'red'
 return 'green'
}
export function log(w,title,text,kind='ok'){
 w.history.unshift({key:++w.serial,at:w.t,title,text,kind})
}
function tone(w,twice=false){
 w.toneBatches++
 w.buzz=[[w.t,w.t+.38]]
 if(twice)w.buzz.push([w.t+.54,w.t+.92])
}
export function select(w,id){
 const s=getScene(id)
 w.scene=id;w.tab=s.tab
}
function openClears(w,d){
 const removed=w.requests.filter(r=>!r.clear||r.clear===d.n)
 if(!removed.length)return ''
 w.requests=w.requests.filter(r=>!removed.includes(r))
 if(!w.requests.length)w.buzz=[]
 const gone=[...new Set(removed.filter(r=>!lit(w,r.icon)).map(r=>r.icon))]
 if(removed.some(r=>r.stops)&&!stop(w))gone.push('stopSign')
 return parts(m('cleared',list(removed.map(sceneTitle))),gone.length&&m('lightsOff',list(gone)),stop(w)&&'stopStays')
}
function countdown(w,d){
 if(d.dir||d.position!==1||!w.power||!d.auto||holds(w,d).length){d.deadline=null;return}
 d.deadline=w.t+order.delay
}
function move(w,d,dir,source,why){
 const title=parts(m('door',d.n),why)
 if(!w.power){log(w,title,'noDoorPower','warn');return false}
 if(dir<0&&d.blocked){log(w,title,'obstructed','warn');return false}
 d.deadline=null
 d.dir=dir
 if(dir===1){
  w.waiting=w.waiting.filter(r=>r.door!==d.n)
  for(const s of scenes)if(s.door===d.n)delete w.presses[s.group]
  d.source=source
  d.reopening=why==='reopen'
  d.auto=!!order.delay&&d.sensor&&source!=='manual'
  const extra=openClears(w,d)
  log(w,title,parts(d.auto?'openAuto':'openManual',extra))
 }else{
  d.closeStarted=w.t
  d.automaticClose=why==='autoClose'
  log(w,title,m('closeTravel',+(d.position*closeSeconds).toFixed(2)))
 }
 return true
}
function service(w,s,remembered=false){
 const d=w.doors[s.door],source=s.out?'outside':'inside'
 if(!w.enabled){
  w.lastPress.discarded=!s.memory
  const prev=w.waiting.some(r=>r.group===s.group)
  if(s.memory&&!prev)w.waiting.push({...s,at:w.t,until:w.t+s.memory})
  log(w,sceneTitle(s),parts('disabled',s.memory?prev?'queued':m('saveRequest',s.memory):'dropped'),'warn')
  return
 }
 if(d.dir>0){log(w,sceneTitle(s),'inMotion');return}
 if(d.position===1&&!d.dir){
  if(d.deadline!=null){countdown(w,d);log(w,sceneTitle(s),'restarted')}
  else log(w,sceneTitle(s),holds(w,d).length?list(holds(w,d)):'alreadyOpen')
  return
 }
 move(w,d,1,source,parts(remembered&&'enabledNow',source+(d.dir<0?'Reopen':'Open')))
}
function press(w,index){
 const s=getScene(w.scene)
 if(!s||index!==0)return
 const title=parts(sceneTitle(s),[1,11].includes(s.id)?s.button.mount:s.button.label)
 if(!w.power){w.lastPress=null;log(w,title,'pressNoPower','warn');return}
 w.lastPress=w.presses[s.group]={scene:s.id,group:s.group,t:w.t}
 if(s.door){log(w,'pressed',title,'info');service(w,s);return}
 let prev=w.requests.find(r=>r.group===s.group)
 if(prev){
  const retrySound=['both','sound'].includes(s.repeat)
  const retryTime=prev.until!=null&&['both','time'].includes(s.repeat)
  if(retrySound)tone(w,s.twice)
  if(retryTime){prev.at=w.t;prev.until=w.t+1.3}
  w.lastPress.repeat=retrySound||retryTime?parts('again',retrySound&&'againSound',retryTime&&'againTime'):'unchanged'
  log(w,title,w.lastPress.repeat,'info')
  return
 }
 const brief=doorList(w).some(d=>(!s.clear||d.n===s.clear)&&(d.dir!==0||d.position>0))
 w.requests.push({...s,at:w.t,until:brief?w.t+1.3:null})
 w.activations++
 tone(w,s.twice)
 const lights=list(s.stops?[s.icon,'stopSign']:[s.icon])
 log(w,title,parts(m(brief?'lightsBrief':'lightsOn',lights),s.twice?'twice':'once','red'))
}
function clearRequests(w){
 w.requests=[];w.waiting=[];w.buzz=[];w.lastPress=null;w.presses={}
}
export function act(w,action){
 const [type,arg]=action.split(':')
 const i=Number(arg),d=w.doors[i]
 switch(type){
 case 'select':select(w,i);break
 case 'press':press(w,i);break
 case 'power':
  w.power=!w.power
  if(!w.power){
   clearRequests(w)
   for(const door of doorList(w)){door.dir=0;door.deadline=null;door.auto=false}
  }
  log(w,parts('power',w.power?'onLabel':'offLabel'),w.power?'readyPower':'lostPower','info');break
 case 'enable':
  w.enabled=!w.enabled
  log(w,parts('enable',w.enabled?'onLabel':'offLabel'),w.enabled?'allowService':'requireService','info')
  if(w.enabled&&w.power){
   const pending=w.waiting;w.waiting=[]
   for(const r of pending)service(w,r,true)
  }break
 case 'hold':
  w.hold=!w.hold;countdown(w,w.doors[2])
  log(w,parts('strollerSwitch',w.hold?'onLabel':'offLabel'),w.hold?'holdOn':w.doors[2].deadline?'holdTime':'holdOff','info');break
 case 'door':
  move(w,d,d.dir>0||(!d.dir&&d.position>.5)?-1:1,'manual','manual');break
 case 'sensor':
  if(!d.sensor)return
  d.blocked=!d.blocked
  if(d.blocked&&d.dir<0){
   log(w,parts(m('door',i),'sensorOn'),'reverse','warn')
   move(w,d,1,d.source,'reopen')
  }else{
   const timed=d.deadline!=null
   countdown(w,d)
   const state=d.blocked?(timed?'cancelTimer':'preventClose'):d.deadline?'restartTime':holds(w,d).length?list(holds(w,d)):'sensorReady'
   log(w,parts(m('door',i),d.blocked?'sensorOn':'sensorOff'),state,d.blocked?'warn':'info')
  }break
 case 'clear':
  clearRequests(w)
  log(w,'clearLabel','clearLog','info');break
 }
}
export function advance(w,dt){
 w.t=+(w.t+dt).toFixed(5)
 for(const r of [...w.requests])if(r.until!=null&&r.until<=w.t+1e-6){
  w.requests.splice(w.requests.indexOf(r),1)
  log(w,parts(sceneTitle(r),'expired'),parts(lit(w,r.icon)?'lampStays':m('lightsOff',m(r.icon)),r.stops&&(stop(w)?'stopStays':'stopOff')))
 }
 for(const r of [...w.waiting])if(r.until<=w.t+1e-6){
  w.waiting.splice(w.waiting.indexOf(r),1)
  w.presses[r.group].expired=true
  log(w,sceneTitle(r),m('expiredRequest',r.memory),'warn')
 }
 if(w.buzz.length&&w.t+1e-6>=w.buzz.at(-1)[1]){
  const count=w.buzz.length
  w.buzz=[]
  log(w,'toneEnd',count===2?'toneTwice':'toneOnce','tone')
 }
 if(!w.power)return
 for(const d of doorList(w)){
  if(d.dir){
   d.position=Math.max(0,Math.min(1,d.position+d.dir*dt/(d.dir>0?1.4:closeSeconds)))
   if(d.position>.999999||d.position<.000001){
    d.position=Math.round(d.position);d.dir=0;countdown(w,d)
    const state=!d.position?'inPlace':d.deadline?'timerStart':holds(w,d).length?list(holds(w,d)):'manualWait'
    log(w,parts(m('door',d.n),d.position?'fullyOpen':'fullyClosed'),state)
   }
  }else if(d.deadline!=null&&w.t+1e-6>=d.deadline){
   move(w,d,-1,d.source,'autoClose')
  }
 }
}
