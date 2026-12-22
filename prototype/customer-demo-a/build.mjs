import {initialLanguage} from './order.js'
import {catalog,format,languages} from './messages.js'
import {build} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const dir=fileURLToPath(new URL('.',import.meta.url))
const target=dir+'../../deliverables/Customer-Demo-Prototype-A1/'
// Reject incomplete pairs before overwriting the last usable preview.
for(const [id,translations] of Object.entries(catalog)){
  const placeholders=languages.map(language=>{
    const value=translations[language]
    if(!value)throw Error('Missing '+language+' text for '+id)
    return (value.match(/\{\d+\}/g)||[]).sort().join(',')
  })
  if(new Set(placeholders).size!==1)throw Error('Inconsistent placeholders in '+id)
}
const pack=await build({
  root:dir,configFile:false,publicDir:false,logLevel:'error',
  define:{'process.env.NODE_ENV':'"production"'},
  build:{lib:{entry:dir+'main.jsx',name:'Preview',formats:['iife']},write:false,
    target:'es2022',minify:'oxc',assetsInlineLimit:2000000}
})
const output=(Array.isArray(pack)?pack[0]:pack).output
const js=output.find(f=>f.type==='chunk').code.replaceAll(/<\/script/gi,'<\\/script')
const css=readFileSync(dir+'style.css','utf8')
const notes=['','three','react','react-dom','scheduler'].map(name=>{
 const prefix=dir+'../../'+(name?'node_modules/'+name+'/':'')
 return (name||'CV Scenario Studio')+'\n'+readFileSync(prefix+'LICENSE','utf8')
}).join('\n').replaceAll('&','&amp;').replaceAll('<','&lt;')
const html='<!doctype html><html lang="'+initialLanguage+'"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+format(initialLanguage,'pageTitle')+'</title><style>'+css+'</style></head><body><div id="app"></div><template id="license-notices"><pre>'+notes+'</pre></template><script>'+js+'</script></body></html>'
mkdirSync(target,{recursive:true})
writeFileSync(target+'Customer-Demo-A1.html',html)
console.log(target+'Customer-Demo-A1.html',Buffer.byteLength(html))
