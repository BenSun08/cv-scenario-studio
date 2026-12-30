import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { runnerImport } from 'vite';
import { sourceInfo } from './m4-source.mjs';

const load = async file => (await runnerImport('./' + file + '.ts',{ configFile:false })).module;
const rules = process.argv[2]==='--rules';
const prefix = rules?['--rules']:[];
const label = rules?'M5':'M4';
const args = process.argv.slice(2+prefix.length);
const [mode = '--scale', tag] = args;
const pressure = rules && mode==='--pressure';
const { profiles } = await load('tools/scale');
const name = p=>p.tier+'-'+p.axis;
assert.ok(args.length<=2 && (pressure || ['--scale','--smoke','--startup'].includes(mode)));
assert.ok(!tag || (!pressure && mode!=='--startup' && profiles.some(p=>name(p)===tag)));

if (mode==='--scale' && !tag) {
  // Fresh processes isolate high water marks. Preserve failed siblings and
  // finish the remaining profiles before returning failure to the caller.
  const errors = [];
  for (const args of [['--startup'],...(rules?[['--pressure']]:[]),...profiles.map(p=>['--scale',name(p)])]) {
    try {
      execFileSync(process.execPath,[process.argv[1],...prefix,...args],{stdio:'inherit',timeout:75*60*1000});
    } catch { errors.push(args.join(' ')); }
  }
  if (errors.length) console.error('Incomplete '+label+' profiles',errors);
  process.exitCode = Number(errors.length>0);
} else {
  const { measureOrders, startOrders } = await load('tools/order-performance');
  const { orderLoad, measuredMembers } = await load('tools/order-load');
  const { studioResources } = await load('tools/resource-catalog');
  const { encodeEngineering } = await load('packages/project/src/engineering');
  const { verifyIcons } = await load('packages/project/src/profile-contract');
  const base = 'deliverables/internal/measurements';
  mkdirSync(base,{recursive:true});
  const smoke = mode==='--smoke';
  const key = mode==='--startup'?'startup':pressure?'large-all':tag??'small-all';
  const dir = mkdtempSync(join(base,label.toLowerCase()+'-'+(pressure?'pressure-':smoke?'trial-':'')+key+'-'));
  console.log(label+' evidence',dir);
  const save = (id,data)=>writeFileSync(join(dir,id+'.json'),JSON.stringify(data,null,2)+'\n',{flag:'wx'});
  const hash = content=>createHash('sha256').update(content).digest('hex');
  const {revision:source,dirty} = sourceInfo();
  save('environment',{
    version:1,milestone:label,started:new Date().toISOString(),mode,key,source,dirty,
    platform:process.platform,os:release(),arch:process.arch,cpu:cpus()[0]?.model,logicalCpus:cpus().length,
    memoryBytes:totalmem(),node:process.version,studio:hash(readFileSync('apps/studio/dist/index.html')),
    dependencies:hash(readFileSync('package-lock.json')),tools:Object.fromEntries(['measure-m4.mjs','m4-source.mjs','order-load.ts',
      'order-performance.ts',...(rules?['rule-performance.ts','rule-pressure.ts']:[]),'measurement.ts','profile-browser.ts','customer-load.ts','scale.ts'].map(
      tool=>[tool,hash(readFileSync('tools/'+tool))])),
  });
  try {
    if (mode==='--startup'||smoke) {
      const result = await startOrders(smoke,save);
      save('startup',result);
      console.log('Startup',result.summary);
    }
    if (mode!=='--startup') {
      const size = profiles.find(p=>name(p)===key);
      const project = await orderLoad(size,rules && !pressure);
      const {tier,axis,...counts} = size;
      assert.deepEqual(measuredMembers(project),counts);
      const t0 = performance.now();
      await verifyIcons(project.assets.icons);
      const t1 = performance.now();
      const bytes = await encodeEngineering(project,studioResources());
      const t2 = performance.now();
      const file = resolve(dir,key+'.cvproj');
      writeFileSync(file,bytes,{flag:'wx'});
      assert.equal(hash(readFileSync(file)),hash(bytes));
      save('input',{tier,axis,counts,assignedIcons:project.studio.profiles.filter(r=>r.face?.asset).length,
        sources:project.sources.records.length,labels:project.translations.entries.length,
        transportBytes:bytes.length,digest:hash(bytes),iconCheckMs:t1-t0,encodeMs:t2-t1,firstWriteAndReadMs:performance.now()-t2});
      if (pressure) {
        const {verifyPressure} = await load('tools/rule-pressure');
        const protectedOrder = await verifyPressure(size,file);
        assert.equal(hash(readFileSync(file)),hash(bytes));
        save('pressure',protectedOrder);
        console.log('Unchanged M4 stress input',protectedOrder);
      } else {
        const result = await measureOrders(size,file,smoke,save,rules?await load('tools/rule-performance'):undefined);
        console.log(key,result.operations.map(r=>[r.phase,r.summary]),'peak browser bytes',result.peakBrowserBytes);
        if (!smoke) assert.ok(result.operations.every(r=>r.summary.state==='measured'));
      }
    }
  } catch (e) {
    save('failure',{key,code:e?.name==='AssertionError'?'assertion':'operation'});
    console.error(label+' measurements incomplete for',key);
    process.exitCode=1;
  }
}
