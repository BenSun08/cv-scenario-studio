import assert from 'node:assert/strict';
import { sourceInfo } from './m4-source.mjs';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runnerImport } from 'vite';

const load = async file => (await runnerImport(file,{configFile:false})).module;
const { handoff } = await load('./tools/m4-check.ts');
const { digest } = await load('./tools/m3-sample-archive.ts');
const base = 'deliverables/internal/handoffs';
mkdirSync(base,{recursive:true});
const dir = resolve(mkdtempSync(join(base,'m4-')));
const out = name=>join(dir,name);
console.log('M4 internal handoff',dir);
for (const folder of ['checks','project']) mkdirSync(out(folder));
copyFileSync('apps/studio/dist/index.html',out('Studio-M4.html'));
const result = await handoff(dir);
writeFileSync(out('checks/verification.json'),JSON.stringify({
  ...sourceInfo(),tested:new Date().toISOString(),
  script:digest(readFileSync('tools/order-journey.ts')),...result,
},null,2)+'\n',{flag:'wx'});
copyFileSync('tools/m4-start.html',out('START.html'));
const files = readdirSync(dir,{recursive:true,withFileTypes:true}).filter(f=>f.isFile())
  .map(f=>join(f.parentPath,f.name).slice(dir.length+1).replaceAll('\\','/')).sort();
for(const [,name] of readFileSync(out('START.html'),'utf8').matchAll(/(?:href|src)="([^"]+)"/g))
  assert.ok(files.includes(name),'Missing handoff file '+name);
const hashes = files.map(name=>digest(readFileSync(out(name)))+'  '+name);
writeFileSync(out('SHA256SUMS'),hashes.join('\n')+'\n',{flag:'wx'});
for (const line of readFileSync(out('SHA256SUMS'),'utf8').trim().split('\n')) {
  const [expected,name] = line.split('  ');
  assert.equal(digest(readFileSync(out(name))),expected);
}
console.log('Reopened',result.observed.length,'projects. Verified',hashes.length,'files including four layouts, exchange, fork and pending draft.');
