import test from 'node:test'
import assert from 'node:assert/strict'
import {configuration, customerHTML} from './config.js'

const input = {
  id:'POC-123', layout:'solo-2', language:'zh-CN', multi:false, service:true,
  sensors:[2], automatic:true, delay:3, verifyDoor:true, expected:5,
}
test('reject incompatible equipment, timings and references', () => {
  for (const [patch, error] of [
    [{sensors:[]}, /2 号门/], [{sensors:[2,3]}, /3 号门/],
    [{delay:0}, /延时/], [{expected:NaN}, /预期/], [{automatic:false}, /流程/],
    [{id:'   '}, /订单/], [{id:'</script>'}, /订单/], [{layout:'unknown'}, /车型/],
    [{language:'fr'}, /语言/]
  ]) assert.throws(()=>configuration({...input,...patch}), error)
})
test('keep engineer expectations independent and omit inactive fields and private notes', () => {
  const order = configuration({...input,notes:'private'})
  assert.equal(order.delay,3)
  assert.equal(order.expected,5)
  assert.ok(!('notes' in order))
  const manual = configuration({...input,automatic:false,verifyDoor:false})
  assert.equal(manual.delay,null)
  assert.equal(manual.expected,null)
})
test('embed only selected assets, keep text inert and round-trip without interpolation', () => {
  const order = configuration(input)
  const assets = {'solo-2':{text:'</script>你好$&'}, 'artic-4':'unrelated'}
  const html = customerHTML({prefix:'<script type="application/json">',suffix:'</script>',assets},order)
  assert.equal(html.match(/<\/script>/g).length,1)
  assert.ok(!html.includes('unrelated'))
  assert.deepEqual(JSON.parse(html.slice(html.indexOf('>')+1,-9)),{order,vehicle:assets['solo-2']})
})
