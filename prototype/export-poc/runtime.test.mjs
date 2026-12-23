import test from 'node:test'
import assert from 'node:assert/strict'

const payload = {
  order:{id:'TEST',language:'en',multi:false,service:true,sensors:[2],delay:3,expected:5},
  vehicle:{layout:{sections:[{doors:[{x:1.14},{x:6.55}]}]}}
}
globalThis.document={getElementById:()=>({textContent:JSON.stringify(payload)})}
const {initial,act,advance,doorList}=await import('./order.js')
const {newSession,command,tick,flows}=await import('./flows.js')

test('two doors, delay of three seconds with an independent five-second expectation',()=>{
  const w=initial()
  assert.equal(doorList(w).length,2)
  for(const cmd of ['enable','select:6','press:0']) act(w,cmd)
  advance(w,1.4)
  assert.equal(w.doors[2].deadline,4.4)
  advance(w,3)
  assert.equal(w.doors[2].dir,-1)
  act(w,'sensor:2')
  assert.equal(w.doors[2].dir,1)
  const a=newSession()
  a.choice=flows.findIndex(f=>f.name==='enableDemo')
  command(a,'auto')
  for(let i=0;i<2000;i++)tick(a,.01)
  assert.equal(a.fault,'diff')
  assert.equal(a.notice.id,'timing')
  assert.deepEqual(a.notice.args,['3.0',5])
})
