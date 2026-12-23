// The single data boundary between this throwaway player and the editor.
export const {order,vehicle} = JSON.parse(document.getElementById('demo-data').textContent)
if(document.documentElement){
  document.documentElement.lang=order.language
  document.title=order.language==='en'?'Customer Demo · CV Scenario Studio':'客户演示 · CV Scenario Studio'
  document.body.classList.toggle('manual',!order.service)
  document.body.classList.toggle('no-auto',!order.delay)
}
// Only the editor's Blob preview needs a handshake. The disk file is independent.
if(globalThis.location?.protocol==='blob:' && parent!==window){
  const signal=type=>parent.postMessage({preview:location.href,type},'*')
  const observer=new MutationObserver(()=>{
    if(document.querySelector('.order strong')?.textContent!==order.id)return
    observer.disconnect()
    requestAnimationFrame(()=>signal('ready'))
  })
  observer.observe(document.getElementById('app'),{childList:true,subtree:true})
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!document.querySelector('.enlarged'))signal('escape')
  },true)
}
