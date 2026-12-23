import {layouts} from '../../src/assets/vehicle-layout.ts'
import soloSide from '../../src/assets/vehicle/solo-2-side.png?inline'
import soloTop from '../../src/assets/vehicle/solo-2-top.png?inline'
import articSide from '../../src/assets/vehicle/artic-4-side.png?inline'
import articTop from '../../src/assets/vehicle/artic-4-top.png?inline'
import {configuration,customerHTML} from './config.js'

const el = id => document.getElementById(id)
const frame = document.querySelector('iframe')
const message = document.querySelector('p')
const vehicle = (id,side,top)=>({layout:layouts.find(l=>l.layoutId===id),side,top})
const template = JSON.parse(el('player').textContent)
template.assets = {
  'solo-2':vehicle('solo-2',soloSide,soloTop),
  'artic-4':vehicle('artic-4',articSide,articTop)
}

function resize(){
  const {clientWidth:w,clientHeight:h}=el('stage')
  const scale=Math.min(1,w/1366,h/768)
  if (!scale) return
  frame.style.width=Math.round(w/scale)+'px'
  frame.style.height=Math.round(h/scale)+'px'
  frame.style.transform='scale('+scale+')'
}
new ResizeObserver(resize).observe(el('stage'))
function expand(on){
  document.querySelector('section').classList.toggle('large',on)
  el('expand').lastChild.textContent=on?'还原预览':'放大预览'
}
el('expand').onclick=()=>expand(!document.querySelector('.large'))
document.addEventListener('keydown',e=>{if(e.key==='Escape')expand(false)})

let url, timer, deadline, pending
function failed(){
  pending=null
  el('state').textContent='加载失败'
  message.textContent='预览启动失败，请重新加载样例。'
}
// Local files and Blob frames can have opaque origins. Match the frame and
// the current object URL instead of accessing the frame's DOM.
window.addEventListener('message',event=>{
  if(!url || event.source!==frame.contentWindow || event.data?.preview!==url)return
  if(event.data.type==='escape')return expand(false)
  if(!pending || event.data.type!=='ready')return
  clearTimeout(deadline)
  const {order,size}=pending
  pending=null
  message.hidden=true
  el('state').textContent='可交互 · 已同步'
  el('export').disabled=el('expand').disabled=false
  el('filename').textContent=order.id+'.html'
  el('size').textContent=(size/1e6).toFixed(2)+' MB'
  el('summary').textContent=(order.layout==='solo-2'?2:4)+' 扇门　·　'+(1+Number(order.multi)+Number(!!order.expected))+' 条流程　·　中英双语'
})
function update(){
  clearTimeout(timer)
  const solo=el('layout').value==='solo-2'
  el('thirdRow').hidden=solo
  if (solo) el('third').checked=false
  el('delay').disabled=!el('auto').checked
  el('expected').disabled=!el('verify').checked
  el('export').disabled=el('expand').disabled=true
  el('filename').textContent=el('size').textContent=el('summary').textContent=''
  clearTimeout(deadline)
  pending=null
  frame.removeAttribute('src')
  if(url) URL.revokeObjectURL(url)
  url=null
  let order
  try{
    order=configuration({
      id:el('order').value,layout:el('layout').value,language:el('language').value,
      multi:el('multi').checked,service:el('service').checked,
      sensors:[2,3].filter(n=>el(n===2?'second':'third').checked),
      automatic:el('auto').checked,delay:el('delay').valueAsNumber,
      verifyDoor:el('verify').checked,expected:el('expected').valueAsNumber
    })
  }catch(e){
    el('state').textContent='配置待修正'
    message.hidden=false
    message.textContent=e.message
    el('tip').textContent='按预览中的提示调整配置，校验通过后即可导出。'
    return
  }
  el('state').textContent='加载中'
  message.hidden=false
  message.textContent='正在生成单文件预览…'
  el('tip').textContent=order.expected
    ?'在「预设演示」中选择最后一条并自动播放。单独修改预期秒数后重试，观察差异提示。'
    :'先选普通下车，按下 STOP，再手动打开任意车门，观察仪表与司机区提醒灯。'
  timer=setTimeout(()=>{
    // Preview and download use the very same immutable bytes.
    const blob=new Blob([customerHTML(template,order)],{type:'text/html;charset=utf-8'})
    url=URL.createObjectURL(blob)
    pending={order,size:blob.size}
    deadline=setTimeout(failed,15000)
    frame.src=url
  },220)
}
el('export').onclick=()=>{
  if(!url)return
  const a=document.createElement('a')
  a.href=url
  a.download=el('filename').textContent
  a.click()
  el('state').textContent='已请求下载'
}
function selectSample(key){
  for(const k of ['solo','artic'])el(k).setAttribute('aria-pressed',String(key===k))
}
function sample(key){
  const b=key==='artic'
  el('order').value=b?'DEMO-B04':'DEMO-A02'
  el('language').value=b?'en':'zh-CN'
  el('layout').value=b?'artic-4':'solo-2'
  for(const id of ['multi','service','second','third','auto','verify'])el(id).checked=b
  el('delay').value=el('expected').value='5'
  selectSample(key)
  update()
}
document.querySelector('form').onsubmit=e=>e.preventDefault()
document.querySelector('form').oninput=()=>{selectSample(null);update()}
for(const k of ['solo','artic'])el(k).onclick=()=>sample(k)
sample('artic')
