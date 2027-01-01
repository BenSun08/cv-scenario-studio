import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { runnerImport } from 'vite';
import { sourceInfo } from './m4-source.mjs';

const args=process.argv.slice(2);
const [mode='--scale',target]=args;
const smoke=mode==='--smoke';
const load=async name=>(await runnerImport('./'+name+'.ts',{configFile:false})).module;
const {profiles}=await load('tools/scale');
const tiers=profiles.filter(p=>p.axis==='all');
assert.ok(args.length<=2 && (smoke || mode==='--scale') && (!target||tiers.some(p=>p.tier===target)));

if(!target) {
  const failed=[];
  for(const {tier} of tiers) {
    try {
      execFileSync(process.execPath,[process.argv[1],mode,tier],{stdio:'inherit',timeout:75*60*1000});
    } catch { failed.push(tier); }
  }
  if(failed.length) console.error('Incomplete M6 batch profiles',failed);
  process.exitCode=Number(failed.length>0);
} else {
  const base=resolve('deliverables/internal/measurements');
  mkdirSync(base,{recursive:true});
  const dir=mkdtempSync(join(base,'m6-'+(smoke?'trial-':'')+target+'-'));
  console.log('M6 batch',dir);
  const save=(name,data)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  const hash=data=>createHash('sha256').update(data).digest('hex');
  const toolFiles=['measure-m6.mjs','m6-performance.ts','order-load.ts','customer-load.ts','profile-browser.ts',
    'measurement.ts','scale.ts','order-performance.ts','resource-catalog.ts'];
  const size=tiers.find(p=>p.tier===target);
  const source=sourceInfo();
  const studio=hash(readFileSync('apps/studio/dist/index.html'));
  save('environment',{milestone:'M6',mode,size,source,started:new Date().toISOString(),
    platform:process.platform,os:release(),arch:process.arch,node:process.version,logicalCpus:cpus().length,
    cpu:cpus()[0]?.model,memoryBytes:totalmem(),studio,dependencies:hash(readFileSync('package-lock.json')),
    tools:Object.fromEntries(toolFiles.map(path=>[path,hash(readFileSync('tools/'+path))]))});
  const {orderLoad,measuredMembers}=await load('tools/order-load');
  const {studioResources}=await load('tools/resource-catalog');
  const {encodeEngineering}=await load('packages/project/src/engineering');
  const {measureValidation}=await load('tools/m6-performance');
  const file=join(dir,'synthetic.cvproj');
  try {
    const p=await orderLoad(size,true);
    const {tier,axis,...counts}=size;
    assert.deepEqual(measuredMembers(p),counts);
    const bytes=await encodeEngineering(p,studioResources());
    writeFileSync(file,bytes,{flag:'wx'});
    save('fixture',{tier,axis,counts,bytes:bytes.length,sha256:hash(bytes),
      fitted:p.studio.profiles.filter(r=>r.face!==null).length,alternate:p.studio.profiles.filter(r=>r.face===null).length});
    const r=await measureValidation(size,file,smoke,save);
    assert.equal(hash(readFileSync(file)),hash(bytes));
    assert.equal(hash(readFileSync('apps/studio/dist/index.html')),studio);
    console.log('Visible batch',r.operation.summary,r.peakBatchBytes,r.verifiedSteps,r.storage);
    if(!smoke) assert.equal(r.operation.summary.state,'measured');
    save('complete',{unchanged:true,finished:new Date().toISOString()});
  } catch(e) {
    save('failure',{phase:'batch',code:e?.name==='AssertionError'?'assertion':e?.name==='TimeoutError'?'timeout':'operation'});
    throw e;
  }
}
