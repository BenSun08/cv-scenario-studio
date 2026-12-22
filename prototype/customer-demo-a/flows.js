import {m,parts} from './messages.js'
import {initial,act,advance,lampNames,stop,lit,log,select} from './order.js'
const op=(title,need,action,check,more={})=>({title,need,action,check,delay:2,...more})
const press=(scene,title,need,check,more={})=>op(title,need,'press:0',check,{scene,...more})
const has=(w,id)=>w.requests.some(r=>r.group===id)
const stopPress=(scene,title,need,lamp,beeps)=>press(scene,title,need,
 (w,p)=>w.activations===p.activations+1,{signals:{lamp,beeps}})
const normal=()=>stopPress(1,'pressFront','expectBell','bell',1)
const again=(extra={})=>press(1,'pressAgain','expectQuiet',(w,p)=>has(w,1)&&silence(w,p)&&w.requests.find(r=>r.id===1)?.until===p.until,{observe:1,...extra})
const waiting=(title,need,check,extra={})=>op(title,need,'wait',check,{delay:0,limit:12,...extra})
const enable=()=>op('enableAction','enableResult','enable',w=>w.enabled)
const requestDoor=n=>press(n===2?6:7,m('pressOutside',n),m('startsOpening',n),(w,p)=>w.doors[n].dir===1&&p.directions[n]!==1)
const full=n=>waiting(m('waitOpen',n),'openCheck',w=>w.doors[n].position===1&&!w.doors[n].dir)
const sensor=(title,need,check,extra={})=>op(title,need,'sensor:2',check,extra)
const silence=(w,p)=>w.toneBatches===p.toneBatches&&w.activations===p.activations
const chair=()=>stopPress(2,'pressChair','chairResult','chair',2)
const clears=(group,options={})=>({clears:group,...options})
const autoClosed=(n,title,need)=>waiting(title,need,w=>w.doors[n].position===0,
 {autoDoor:n,delayBeforeClose:5,target:2,limit:9})
export const flows=[
 {name:'stopDemo',intro:'stopIntro',steps:[
  normal(),again(),
  op('anyDoor','anyResult','door:1',w=>!lit(w,'bell')&&!stop(w),clears(1,{anyDoor:true})),
  stopPress(1,'whenOpen','briefResult','bell',1),
  waiting('observeOff','offResult',w=>!lit(w,'bell')&&!stop(w),{target:1.3,limit:1.5})
 ]},
 {name:'multipleDemo',intro:'multipleIntro',steps:[chair(),normal(),
  op('open1','onlyBellOff','door:1',w=>!lit(w,'bell')&&lit(w,'chair')&&stop(w),clears(1)),
  op('open2','chairOff','door:2',w=>!stop(w)&&!lit(w,'chair'),clears(2))
 ]},
 {name:'enableDemo',intro:'enableIntro',steps:[
  press(6,'press2','disabledResult',(w,p)=>w.power&&silence(w,p)&&!w.doors[2].dir&&!w.waiting.length&&!w.enabled,{observe:1}),
  enable(),requestDoor(2),full(2),
  waiting('waitAuto','wait5',w=>w.doors[2].dir<0,{autoDoor:2,target:5,limit:6}),
  waiting('waitClosed','close2',w=>!w.doors[2].position,{autoDoor:2,target:2,limit:3})
 ]},
 {name:'memoryDemo',intro:'memoryIntro',steps:[
  press(7,'press3','awaitEnable',w=>w.waiting.some(r=>r.door===3)),
  op('enable8','opens3','enable',(w,p)=>p.stored&&w.enabled&&w.doors[3].dir===1&&!w.waiting.length),
  full(3),autoClosed(3,'wait3','delay3')
 ]},
 {name:'holdDemo',intro:'holdIntro',enable:true,steps:[
  requestDoor(2),requestDoor(3),full(3),
  op('setHold','timer3','hold',w=>w.hold&&!w.doors[2].deadline&&!!w.doors[3].deadline,{delay:1.5}),
  waiting('observe3','held2',w=>!w.doors[3].position&&w.doors[2].position===1&&w.hold,{autoDoor:3}),
  sensor('block2','twoHolds',w=>w.hold&&w.doors[2].blocked),
  op('unsetHold','stillBlocked','hold',w=>!w.hold&&w.doors[2].blocked&&!w.doors[2].deadline),
  sensor('release2','fresh5',w=>!w.doors[2].blocked&&!!w.doors[2].deadline),
  waiting('watchClose','bothOff',w=>w.doors[2].dir===-1,{autoDoor:2,target:5,limit:7})
 ]},
 {name:'pinchDemo',intro:'pinchIntro',enable:true,steps:[
  requestDoor(2),full(2),
  sensor('blockClosing','reopens',w=>w.doors[2].blocked&&w.doors[2].dir===1,{when:w=>w.doors[2].dir===-1,delay:.5,limit:12}),
  full(2),sensor('release2','again5',w=>!w.doors[2].blocked&&!!w.doors[2].deadline),
  autoClosed(2,'wait2','normalClose')]},
 {name:'shortDemo',intro:'shortIntro',open:true,steps:[
   normal(),again({delay:.8}),
   waiting('verifyTime','noExtension',w=>!lit(w,'bell')&&!stop(w),{measureLights:true,target:1.3,limit:2})
 ]},
 {name:'comboDemo',intro:'comboIntro',steps:[
   press(5,'chairBoard','boardResult',w=>has(w,5)&&lit(w,'chair')&&!stop(w)),
   press(13,'strollerBoard','sameButton',(w,p)=>has(w,5)&&silence(w,p),{observe:1}),
   op('open2','boardCleared','door:2',w=>!has(w,5),clears(5))
 ]},
 {name:'diffDemo',intro:'diffIntro',steps:[
  press(1,'standardPress','expectNone', (w,p)=>w.toneBatches===p.toneBatches,{difference:'oneInstead'}),
  waiting('wait4','notScheduled',w=>w.doors[4].position===1,{limit:3,timeout:w=>w.doors[4].position===0?m('timedOutDoor',3):m('limitHit',3)}),
  op('open1','normalCleared','door:1',w=>!has(w,1),clears(1))
 ]}
]
// Recommend only a preset which actually presses the selected button.
export const related=id=>flows.find(f=>f.steps.some(s=>s.scene===id))

export function newSession(){
 const w=initial()
 log(w,'ready','initial','info')
 return {w,choice:0,mode:'free',loop:false,round:1,completed:0,index:0,results:[],paused:false,notice:'',fault:'',last:0}
}
export const current=a=>flows[a.choice]
export const active=a=>['auto','guide'].includes(a.mode)
export const step=a=>active(a)?current(a).steps[a.index]:null
export function start(a,mode,next=false){
 const f=current(a)
 const w=initial()
 a.lights=null
 w.enabled=!!f.enable
 if(f.open)w.doors[1].position=1
 Object.assign(a,{w,mode,paused:false,fault:'',index:0,notice:'',results:[],round:next?a.round+1:1,completed:next?a.completed:0,auto:mode==='auto'})
 log(w,mode==='auto'?'auto':'guided',parts(f.name,f.intro),'info')
 enter(a)
}
function enter(a){
 const s=step(a),w=a.w
 a.since=w.t;a.ready=null;a.observing=null;a.notice='';a.fault=''
 if(!s){
  a.mode='done';a.completed++;a.ended=w.t
  log(w,'done',m('finished',a.results.length))
  return
 }
 if(s.scene&&s.scene!==w.scene)select(w,s.scene)
 if(!s.when)a.ready=w.t
 if(s.action==='wait')checkWait(a,s)
}
function pass(a,result='ok',detail=''){
 a.results[a.index]={result,detail,at:a.w.t};a.index++;a.paused=false;enter(a)
}
function fault(a,type,msg){
 a.fault=type;a.notice=msg
 if(a.mode==='auto'||type==='timeout')a.paused=true
 log(a.w,type==='timeout'?'timeout':'mismatch',msg,'warn')
}
// The short demo's lamps can go dark during the preceding repeat observation.
// Measure the transition itself, even if the user cuts power between ticks.
function observeLights(a){
 if(a.lights&&a.lights.duration==null&&(!lit(a.w,'bell')||!stop(a.w))){
  a.lights.duration=a.w.t-a.lights.start
 }
}
function checkWait(a,s){
 const w=a.w
 if(!s.check(w))return false
 let elapsed=w.t-a.since
 const door=w.doors[s.autoDoor]
 const mismatch=(actual,expected)=>Math.abs(actual-expected)>.12&&m('timing',actual.toFixed(1),expected)
 let reason
 if(door&&!door.automaticClose)reason=m('manualInstead',door.n)
 else if(s.delayBeforeClose){
  reason=mismatch(door.closeStarted-a.since,s.delayBeforeClose)
  elapsed=w.t-door.closeStarted
 }
 if(s.measureLights)elapsed=a.lights?.duration??0
 if(!reason&&s.target)reason=mismatch(elapsed,s.target)
 if(reason)fault(a,'diff',reason)
 else pass(a)
 return true
}
export function command(a,cmd){
 const w=a.w
 switch(cmd){
 case 'auto':case 'guide':start(a,cmd);return
 case 'pause':a.paused=true;return
 case 'resume':
  if(a.fault==='diff')pass(a,'diff',a.notice)
  else a.paused=false
  return
 case 'restart':start(a,a.auto?'auto':'guide');return
 case 'retry':a.paused=false;enter(a);return
 case 'skip':pass(a,'timeout',a.notice);return
 case 'free':case 'exit':
  log(w,a.mode==='auto'&&cmd==='free'?'take':'free','retain','info')
  Object.assign(a,{mode:'free',paused:false,notice:'',fault:'',results:[],index:0,loop:false,auto:false})
  return
 case 'reset':Object.assign(a,newSession());return
 }
 if(a.mode==='auto'||a.paused||a.mode==='done')return
 if(a.mode==='free'||cmd.startsWith('select:')){act(w,cmd);return}
 const s=step(a)
 if(a.fault){act(w,cmd);return}
 if(cmd==='clear'){
  act(w,cmd);observeLights(a);a.observing=null;a.notice='checkStep';return
 }
 const match=(cmd===s.action||(s.anyDoor&&cmd.startsWith('door:'))||(s.scene&&cmd.startsWith('press:')))&&(!s.scene||s.scene===w.scene)
 if(!a.observing&&match&&(!s.when||s.when(w))){
  execute(a,cmd)
 }else{
  act(w,cmd);observeLights(a);a.notice=parts('currentStep',s.title)
 }
}
function signalDifference(w,before,{lamp,beeps}){
 const count=w.toneBatches===before.toneBatches?0:w.buzz.length
 const indicator=lit(w,lamp),driver=stop(w)
 if(indicator&&driver&&count===beeps)return
 // Include matching responses as well as the mismatch in the saved detail.
 const item=(name,on)=>parts(name,on?'lit':'unlit',on?'passed':'mismatch')
 return parts(item(lampNames[lamp],indicator),item('stopSign',driver),
  parts('buzzer',['silent','once','twice'][count],count===beeps?'passed':'mismatch'))
}
function execute(a,cmd){
 const w=a.w,s=step(a)
 const before={toneBatches:w.toneBatches,activations:w.activations,until:w.requests.find(r=>r.id===1)?.until,
  directions:w.doors.map(d=>d?.dir),stored:w.waiting.some(r=>r.id===7),hadRequest:has(w,s.clears)}
 if(s.scene&&w.scene!==s.scene)select(w,s.scene)
 act(w,cmd)
 if(s.signals?.lamp==='bell')a.lights={start:w.t}
 observeLights(a)
 let difference=s.signals&&signalDifference(w,before,s.signals)
 if(s.clears){
  const door=w.doors[Number(cmd.split(':')[1])]
  if(door.dir!==1)difference=w.history[0].text
  else if(!before.hadRequest||has(w,s.clears))difference='noRequest'
 }
 if(difference||!s.check(w,before)){
  fault(a,'diff',difference||s.difference||w.history[0].text)
 }else if(s.observe){
  a.observing={until:w.t+s.observe,toneBatches:w.toneBatches,actions:w.activations,doors:w.doors.map(d=>d&&d.dir)}
 }else pass(a)
}
export function tick(a,dt){
 if(a.paused)return
 const w=a.w
 advance(w,dt)
 if(a.mode==='done'){
  if(a.loop&&a.auto&&w.t-a.ended>=4)start(a,'auto',true)
  return
 }
 if(!active(a)||a.fault)return
 observeLights(a)
 const s=step(a)
 const elapsed=w.t-a.since
 if(a.observing){
  const obs=a.observing
  if(w.toneBatches!==obs.toneBatches||obs.actions!==w.activations||w.doors.some((d,i)=>d&&d.dir&&d.dir!==obs.doors[i]))fault(a,'diff','extra')
  else if(w.t+1e-6>=obs.until){log(w,'observed','quiet','info');pass(a)}
  return
 }
 if(s.action==='wait'){
  if(checkWait(a,s))return
 }else{
  if(s.when){
   if(!s.when(w))a.ready=null
   else if(a.ready==null)a.ready=w.t
  }
  if(a.mode==='auto'&&a.ready!=null&&w.t-a.ready+1e-6>=s.delay){
   execute(a,s.action);return
  }
 }
 if(s.limit&&elapsed+1e-6>=s.limit)fault(a,'timeout',s.timeout?.(w)??m('limitHit',s.limit))
}
