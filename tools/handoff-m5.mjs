import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runnerImport } from 'vite';
import { sourceInfo } from './m4-source.mjs';

const load=async path=>(await runnerImport(path,{configFile:false})).module;
const { handoff }=await load('./tools/m5-check.ts');
const { digest }=await load('./tools/m3-sample-archive.ts');
const args=process.argv.slice(2);
assert.ok(!args.length || args.length===1 && args[0]==='--m4');
const archive='deliverables/internal/M4-Delivery/m4-verified/project/DEMO-ARCH-001.cvproj';
const prior=args.length?readFileSync(archive):undefined;
if (prior) assert.equal(digest(prior),'32ca06322ccb0d8ead9b72b8ac32d12e9e1108015707c292ec937998cdc3b274');
const base='deliverables/internal/handoffs';
mkdirSync(base,{recursive:true});
const dir=resolve(mkdtempSync(join(base,'m5-')));
const out=name=>join(dir,name);
console.log('M5 internal handoff',dir);
for (const folder of ['checks','project']) mkdirSync(out(folder));
copyFileSync('apps/studio/dist/index.html',out('Studio-M5.html'));
const source=sourceInfo();
const result=await handoff(dir,prior);
if (prior) assert.ok(readFileSync(archive).equals(prior),'M4 archive changed');
assert.deepEqual(sourceInfo(),source,'Checkout changed during the trial');
writeFileSync(out('checks/verification.json'),JSON.stringify({
  ...source,tested:new Date().toISOString(),...result,
},null,2)+'\n',{flag:'wx'});
copyFileSync('tools/m5-start.html',out('START.html'));
const files=readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  .map(f=>join(f.parentPath,f.name).slice(dir.length+1).replaceAll('\\','/')).sort();
for (const [,name] of readFileSync(out('START.html'),'utf8').matchAll(/(?:href|src)="([^"]+)"/g))
  assert.ok(files.includes(name),'Missing handoff file '+name);
const hashes=files.map(name=>digest(readFileSync(out(name)))+'  '+name);
writeFileSync(out('SHA256SUMS'),hashes.join('\n')+'\n',{flag:'wx'});
for (const line of readFileSync(out('SHA256SUMS'),'utf8').trim().split('\n')) {
  const [expected,name]=line.split('  ');
  assert.equal(digest(readFileSync(out(name))),expected);
}
console.log('Verified',result.observed.length,'projects and',hashes.length,'files, including both HARBOR attempts.');
