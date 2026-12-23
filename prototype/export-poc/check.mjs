// Run against the actual disk artifact. No dev server or app-specific test hooks.
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createHash} from 'node:crypto'
import {copyFile,readFile,writeFile,mkdtemp,mkdir,readdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'

const root=fileURLToPath(new URL('../../',import.meta.url))
const output=join(root,'deliverables/Export-PoC')
const results=join(root,'test-results/export-poc')
await mkdir(results,{recursive:true})
const browser=await chromium.launch({channel:process.env.CV_BROWSER||'chrome',args:['--enable-unsafe-swiftshader']})
const errors=[]
const evidence={platform:process.platform,browser:browser.version(),offline:true,files:[],errors}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const elapsed=start=>Math.round(performance.now()-start)
async function isolated(file,width=1366,height=768){
  const directory=await mkdtemp(join(tmpdir(),'cv-export-'))
  const dest=join(directory,'独立演示.html')
  await copyFile(file,dest)
  assert.deepEqual(await readdir(directory),['独立演示.html'])
  const url=pathToFileURL(dest).href
  const p=await browser.newPage({offline:true,viewport:{width,height},acceptDownloads:true})
  p.setDefaultTimeout(9000)
  p.on('request',r=>{
    if (r.url()!==url&&!/^(blob|data|about):/.test(r.url()))errors.push(r.url().slice(0,100))
  })
  p.on('requestfailed',r=>errors.push('failed '+r.url().slice(0,100)))
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',c=>{if(c.type()==='error')errors.push(c.text().slice(0,160))})
  return {p,url}
}
async function waitReady(p){
  await p.locator('#export:enabled').waitFor()
  return p.frameLocator('iframe')
}
async function operate(v,n){
  const click=s=>v.locator(s).click()
  const count=s=>v.locator(s).count()
  assert.equal(await count('.doorRow'),n)
  assert.equal(await count('[data-pin]'),n)
  assert.equal(await count('.sensors'),n===2?0:2)
  assert.equal(await count('.flowSelect option'),n===2?1:3)
  assert.equal(await count('.sceneOpt'),n===2?1:3)
  assert.equal(await count('.req'),0)
  assert.ok(await v.locator('canvas.model').isVisible())
  await click('[data-scene="1"]')
  await click('.realKey')
  assert.equal(await count('.req'),1)
  assert.equal(await count('.driver .on'),1)
  if(n===4){
    await click('[data-scene="2"]')
    await click('.realKey')
    assert.equal(await count('.req'),2)
  }
  await click('.doorRow:first-child .switch')
  assert.equal(await count('.req'),n===4?1:0)
  const state=await v.locator('.order strong,.order p,.requests h2,.lamp.lit,.driver small,.flowSelect option').allTextContents()
  if(n===4)await click('.doorRow:nth-child(2) .switch')
  assert.equal(await count('.req'),0)
  await click('header .controls > button:last-child')
  return state
}
async function exportFile(p,id,doors){
  const v=await waitReady(p)
  assert.equal(await v.locator('.order strong').textContent(),id)
  await p.screenshot({path:join(results,id+'-editor.png')})
  if(doors){
    // Chromium's Playwright frame coordinates ignore the parent transform.
    // Exercise a scaled pointer click, then use the full-size interactive view.
    const box=await p.locator('iframe').boundingBox()
    const {x,y}=await v.locator('[data-scene="1"]').evaluate(node=>{
      const r=node.getBoundingClientRect()
      return {x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight}
    })
    await p.mouse.click(box.x+box.width*x,box.y+box.height*y)
    await v.locator('.realKey').waitFor()
    await p.click('#expand')
    await p.waitForFunction(()=>document.querySelector('iframe').style.transform==='scale(1)')
  }
  const before=doors?await operate(v,doors):null
  if(doors)await p.click('#expand')
  const previewHash=await p.evaluate(async()=>{
    const bytes=await (await fetch(document.querySelector('iframe').src)).arrayBuffer()
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('')
  })
  const event=p.waitForEvent('download')
  const start=performance.now()
  await p.click('#export')
  const download=await event
  assert.equal(download.suggestedFilename(),id+'.html')
  const path=join(results,id+'.html')
  await download.saveAs(path)
  const downloadMs=elapsed(start)
  const bytes=await readFile(path), html=bytes.toString()
  assert.equal(hash(bytes),previewHash)
  for(const exclude of ['DEMO-A02','DEMO-B04','CUSTOM-03','DEMO-2612','配置订单','导出独立 HTML','订单工作台','createObjectURL(']){
    if(exclude!==id)assert.ok(!html.includes(exclude),'unexpected marker '+exclude)
  }
  assert.ok(html.includes('id="license-notices"'))
  const info={id,bytes:bytes.length,sha256:previewHash,downloadMs}
  console.log('Downloaded and matched preview',info)
  evidence.files.push(info)
  return {path,before,info,doors}
}
async function testPlayer({path,before,info,doors}){
  const {p,url}=await isolated(path)
  const start=performance.now()
  await p.goto(url)
  await p.locator('.order strong').waitFor()
  await p.locator('canvas.model:visible').waitFor()
  info.openMs=elapsed(start)
  const zh=doors!==4
  assert.equal(await p.locator('html').getAttribute('lang'),zh?'zh-CN':'en')
  assert.equal(await p.locator('.order strong').textContent(),info.id)
  const data=JSON.parse(await p.locator('#demo-data').textContent())
  assert.equal(data.vehicle.layout.layoutId,doors===4?'artic-4':'solo-2')
  assert.equal(data.order.delay,doors===4?5:doors===2?null:3)
  assert.equal(data.order.expected,doors===2?null:5)
  assert.equal(await p.locator('form,#export,#player').count(),0)
  if(doors){
    await p.screenshot({path:join(results,info.id+'-home.png')})
    assert.deepEqual(await operate(p,doors),before)
    // Check both embedded raster views actually paint, rather than just switching tabs.
    for(const index of [1,2]){
      await p.locator('.stageTop .seg button').nth(index).click()
      await p.waitForFunction(()=> {
        const c=document.querySelector('.flat')
        return !c.hidden&&c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data[3]>0
      })
      await p.screenshot({path:join(results,info.id+'-flat'+index+'.png')})
    }
    await p.locator('.stageTop .seg button').first().click()
    await p.click('.doorRow:nth-child(2) .switch')
    await p.locator('.doorRow:nth-child(2) .switch').filter({hasText:zh?/已开$/:/Open$/}).waitFor()
    if(doors===4){
      await p.click('header .controls > button:last-child')
      await p.click('.switches .switch:nth-child(2)')
      await p.locator('.scenes .seg button').last().click()
      await p.click('[data-scene="6"]')
      await p.click('.realKey')
      const row=p.locator('.doorRow:nth-child(2)')
      await row.locator('.sensors small').filter({hasText:'Closing in'}).waitFor()
      await row.locator('.switch').filter({hasText:'Closing'}).waitFor()
      await row.locator('.sensors button').click()
      await row.locator('.switch').filter({hasText:'Opening'}).waitFor()
      await row.locator('.sensors button[aria-pressed=true]').waitFor()
      await p.locator('.tabRow .tabs button').last().click()
      const stamp=async label=>{
        const text=await p.locator('.log article').filter({hasText:label}).last().locator('time').textContent()
        const [minutes,seconds]=text.split(':').map(Number)
        return Math.round((minutes*60+seconds)*1000)
      }
      info.demoCountdownMs=await stamp('Door 2 · Automatic close')-await stamp('Door 2 · Fully open')
      assert.equal(info.demoCountdownMs,5000)
    }
    // Drop the real WebGL context during a request. Check fallback and state together.
    await p.click('header .controls > button:last-child')
    await p.click('[data-scene="1"]')
    await p.click('.realKey')
    await p.locator('canvas.model').evaluate(canvas=>canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext())
    await p.locator('canvas.flat:visible').waitFor()
    assert.equal(await p.locator('.req').count(),1)
    await p.click('.doorRow:first-child .switch')
    assert.equal(await p.locator('.req').count(),0)
    info.fallback='passed'
  }
  // Replay each preset in both languages, comparing the full series of event times.
  await p.clock.install({time:new Date('2026-01-01T00:00:00Z')})
  await p.clock.pauseAt(new Date('2026-01-01T00:00:01Z'))
  await p.reload()
  const totals=doors===2?[5]:doors===4?[5,4,6]:[5,6]
  info.playback=[]
  for(const [i,total] of totals.entries()){
    let baseline
    for(const lang of ['zh-CN','en']){
      await p.click('[data-language="'+lang+'"]')
      await p.click('header .controls > button:last-child')
      await p.selectOption('.flowSelect',String(i))
      await p.click('.start .primary')
      await p.clock.fastForward(30000)
      if(!doors&&i===1){
        await p.locator('.warning').waitFor()
        const actual=await p.locator('.warning').innerText()
        assert.doesNotMatch(await p.locator('.doorRow:nth-child(2)').innerText(),/需手动关门|Manual closing required/)
        assert.match(actual,/3\.0/)
        assert.match(actual,/5/)
        await p.screenshot({path:join(results,info.id+'-difference-'+lang+'.png')})
      }else{
        await p.locator('.finish').waitFor()
        assert.deepEqual(await p.locator('.stats strong').allTextContents(),[String(total),'0','0'])
      }
      await p.locator('.tabRow .tabs button').last().click()
      const times=await p.locator('.log time').allTextContents()
      assert.ok(times.length>=total)
      if(baseline)assert.deepEqual(times,baseline)
      baseline=times
    }
    info.playback.push({preset:i+1,steps:total,events:baseline.length,result:!doors&&i===1?'intentional difference':'passed'})
  }
  await p.close()
  console.log('Offline player verified',info.id,info.openMs,info.playback)
}
try{
  const editor=join(output,'Engineer.html')
  evidence.editorSha256=hash(await readFile(editor))
  const {p,url}=await isolated(editor,1440,900)
  await p.goto(url)
  await waitReady(p)
  await p.uncheck('#second')
  assert.ok(await p.isDisabled('#export'))
  assert.match(await p.locator('[role=alert]').innerText(),/2 号门/)
  await p.click('#solo')
  const a=await exportFile(p,'DEMO-A02',2)
  await p.click('#artic')
  const b=await exportFile(p,'DEMO-B04',4)
  // A third order assembled in the editor rather than loading another fixture.
  await p.fill('#order','CUSTOM-03')
  await p.selectOption('#layout','solo-2')
  await p.selectOption('#language','zh-CN')
  await p.uncheck('#multi')
  await p.fill('#delay','3')
  const c=await exportFile(p,'CUSTOM-03',null)
  await p.close()
  const templates=await Promise.all([a,b,c].map(async({path})=>{
    const html=await readFile(path,'utf8')
    const marker='<script type="application/json" id="demo-data">'
    assert.equal(html.split(marker).length,2)
    const start=html.indexOf(marker)+marker.length
    return hash(html.slice(0,start)+html.slice(html.indexOf('</script>',start)))
  }))
  assert.equal(new Set(templates).size,1)
  evidence.templateSha256=templates[0]
  for(const item of [c,a,b])await testPlayer(item)
  assert.deepEqual(errors,[])
  for(const {path,info} of [a,b,c])await copyFile(path,join(output,info.id+'.html'))
  await writeFile(join(results,'verification.json'),JSON.stringify(evidence,null,2)+'\n')
  console.log('PASS',browser.version(),results)
}finally{
  if(errors.length)console.error(errors)
  await browser.close()
}
