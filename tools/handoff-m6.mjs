import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { runnerImport } from 'vite';
import { sourceInfo } from './m4-source.mjs';

const args=process.argv.slice(2);
assert.ok(!args.length || args.length===1 && args[0]==='--m5','Expected only --m5 or no arguments');
const load=async path=>(await runnerImport(path,{configFile:false})).module;
const {checkPack,checkGuide}=await load('./tools/m6-check.ts');
const {digest}=await load('./tools/m3-sample-archive.ts');
const orbit='deliverables/internal/M5-Delivery/m5-verified/project/ORBIT-417.cvproj';
const prior=args.length?readFileSync(orbit):undefined;
if(prior) assert.equal(digest(prior),'18c878a653765b9bd8cdeb15bea4bb0da0a3dd5108515cde0f134a36f829bebc');
const base='deliverables/internal/handoffs';
mkdirSync(base,{recursive:true});
const dir=resolve(mkdtempSync(join(base,'m6-')));
const path=name=>join(dir,name);
const source=sourceInfo();
console.log('M6 internal handoff',dir);
const studio='apps/studio/dist/index.html';
copyFileSync(studio,path('Studio-M6.html'));
copyFileSync('tools/m6-start.html',path('START.html'));
mkdirSync('test-results',{recursive:true});
const output=mkdtempSync('test-results/m6-exercise-');
execFileSync(process.execPath,['node_modules/@playwright/test/cli.js','test','--config','tools/studio.playwright.ts',
  'm6-validation.spec.ts','m6-handoff.spec.ts','--output',output],
  {stdio:'inherit',env:{...process.env,CV_M6_M5:prior?'1':'0'}});
const list=folder=>readdirSync(folder,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  .map(f=>join(f.parentPath,f.name));
const generated=list(output);
const result=await checkPack(dir,name=>{
  const matches=generated.filter(f=>basename(f)===name);
  assert.equal(matches.length,1,'Expected exactly one '+name);
  return readFileSync(matches[0]);
},prior);
const guide=await checkGuide(dir);
if(prior) assert.ok(readFileSync(orbit).equals(prior),'Changed ORBIT source');
assert.deepEqual(sourceInfo(),source,'Checkout changed during the exercise');
assert.ok(readFileSync(path('Studio-M6.html')).equals(readFileSync(studio)),'Changed editor');
writeFileSync(path('checks/verification.json'),JSON.stringify({
  ...source,milestone:'M6',tested:new Date().toISOString(),input:prior?'preserved M5':'rebuilt',
  browser:process.env.CV_BROWSER??'chrome',guide,editor:digest(readFileSync(studio)),...result,
},null,2)+'\n',{flag:'wx'});
const files=list(dir).map(f=>f.slice(dir.length+1).replaceAll('\\','/')).sort();
for(const [,name] of readFileSync(path('START.html'),'utf8').matchAll(/(?:href|src)="([^"]+)"/g))
  assert.ok(name.startsWith('#') ? /^[#][a-z]+$/.test(name) &&
    readFileSync(path('START.html'),'utf8').includes('id="'+name.slice(1)+'"') : files.includes(name),
    'Missing handoff target '+name);
const hashes=files.map(name=>digest(readFileSync(path(name)))+'  '+name);
writeFileSync(path('SHA256SUMS'),hashes.join('\n')+'\n',{flag:'wx'});
for(const row of readFileSync(path('SHA256SUMS'),'utf8').trim().split('\n')) {
  const [expected,name]=row.split('  ');
  assert.equal(digest(readFileSync(path(name))),expected);
}
console.log('Verified',result.observed.length,'projects,',result.exchangeFiles,'workspace files and',hashes.length,'hashes.');
