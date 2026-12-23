// Developer-only build. The engineer gets one HTML with one precompiled player.
import {build} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(new URL('.',import.meta.url))
const read=path=>readFileSync(here+path,'utf8')
const a1='../customer-demo-a/'
const target=here+'../../deliverables/Export-PoC/'
const escapeScript=s=>s.replace(/<\/script/gi,'<\\/script')
const notices=['','three','react','react-dom','scheduler'].map(name=>
  (name||'CV Scenario Studio')+'\n'+read('../../'+(name?'node_modules/'+name+'/':'')+'LICENSE')
).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')

// Reuse the actual A1 React view. Redirect only the three order-sensitive modules.
const playerModules={
  name:'poc-player',
  enforce:'pre',
  resolveId(id, importer){
    if(importer?.endsWith('/customer-demo-a/main.jsx') &&
       ['./order.js','./vehicle.js','./flows.js'].includes(id))return here+id.slice(2)
  }
}
async function bundle(entry,plugins=[]){
  const result=await build({
    root:here,configFile:false,publicDir:false,logLevel:'error',plugins,
    define:{'process.env.NODE_ENV':'"production"'},
    build:{lib:{entry:here+entry,name:'Offline',formats:['iife']},write:false,
      target:'es2022',minify:'oxc',assetsInlineLimit:2000000}
  })
  const {output}=Array.isArray(result)?result[0]:result
  if(output.length!==1||output[0].type!=='chunk')throw Error('Expected one self-contained bundle')
  return escapeScript(output[0].code)
}
const player=await bundle(a1+'main.jsx',[playerModules])
if(player.includes('DEMO-2612'))throw Error('Fixed A1 order leaked into template')
const editor=await bundle('editor.js')
const template={
  prefix:`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>${read(a1+'style.css')}
.manual .switches .switch:not(:first-child),.no-auto .switches .switch:nth-child(3){display:none}
.order strong{overflow-wrap:anywhere}
</style></head><body><div id="app"></div><template id="license-notices"><pre>${notices}</pre></template>
<script type="application/json" id="demo-data">`,
  suffix:'</script><script>'+player+'</script></body></html>',
}
const html=read('editor.html').replace('<!--style-->',()=>'<style>'+read('editor.css')+'</style>')
  .replace('<!--template-->',()=>'<script type="application/json" id="player">'+JSON.stringify(template).replaceAll('<','\\u003c')+'</script>')
  .replace('<!--editor-->',()=>'<script>'+editor+'</script>')
mkdirSync(target,{recursive:true})
writeFileSync(target+'Engineer.html',html)
console.log('Engineer.html',Buffer.byteLength(html),'bytes')
