import assert from 'node:assert/strict';
import { constants, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assembleCustomer, confirmSources, editCase, editWording, encodeEngineering, initialChange,
  inspectBatch, openEngineering, previewOrder, reconnect, saveRevision, validateProject, type StudioProject } from '@cv/project';
import { makeSample } from './m3-sample';
import { digest, packageSample } from './m3-sample-archive';
import { studioResources } from './resource-catalog';

const marker='<meta name="cv-order" content="CV_CUSTOMER_DATA">';
const cases=(r:Awaited<ReturnType<typeof validateProject>>)=>r.cases.map(c=>c.status);

// TEST-015 uses known synthetic bytes and a fresh pair of directories.
// No source, transferred draft or failed copy may be overwritten.
export async function checkExchange(root:string,template=marker,prior?:Buffer) {
  const resources=studioResources();
  const at=(name:string)=>join(root,name);
  for (const side of ['west','east']) {
    mkdirSync(at(side));
    for(const folder of ['orders','exchange']) mkdirSync(at(side+'/'+folder));
  }
  const originals=new Map<string,string>();
  const keep=(name:string,bytes:Uint8Array)=>{
    writeFileSync(at(name),bytes,{flag:'wx'});
    assert.equal(digest(readFileSync(at(name))),digest(bytes));
    originals.set(name,digest(bytes));
  };
  const transfer=(name:string)=>{
    const west='west/orders/'+name+'.cvproj',east='east/orders/'+name+'.cvproj';
    copyFileSync(at(west),at(east),constants.COPYFILE_EXCL);
    assert.equal(digest(readFileSync(at(east))),originals.get(west));
    originals.set(east,originals.get(west)!);
    return east;
  };
  async function load(name:string,status:'ready'|'pending'='ready') {
    const result=await openEngineering(readFileSync(at(name)),resources);
    assert.equal(result.status,status);
    return result;
  }
  async function save(p:StudioProject,side:string,name:string) {
    const path=side+'/orders/'+name+'.cvproj';
    const saved=saveRevision(p,'saved-'+name,new Date().toISOString());
    keep(path,await encodeEngineering(saved,resources));
    return path;
  }
  const legacy=await packageSample(makeSample());
  if(prior) assert.ok(prior.equals(legacy),'Unexpected ORBIT source');
  keep('west/exchange/ORBIT-417-v3.cvproj',prior??legacy);
  const original=await load('west/exchange/ORBIT-417-v3.cvproj');
  assert.equal(original.sourceFormat,3);
  const p=original.project;
  const words={zh:'请先核对使能状态',en:'Check enable state first'};
  const reviewed=editWording(p,p.order.id+'#permission',words,'confirm');
  const report=await validateProject(reviewed,'all');
  assert.deepEqual(cases(report),['pass','pass']);
  const path=await save(report.project,'west','ORBIT-417');
  const west=(await load(path)).project;
  const received=await load(transfer('ORBIT-417'));
  assert.equal(received.sourceFormat,4);
  assert.deepEqual(received.project,west);
  const inspection=await validateProject(received.project);
  const {flows,cases:checks}=inspection;
  assert.equal(flows.length,p.scenarios.flows.length);
  assert.ok([...flows,...checks].every(r=>r.record && r.status==='pass'));
  const branches=checks.map(r=>r.record!.witness[0]!.value);
  assert.deepEqual(branches,['hit','miss']);
  const input={...west.order.initial,on:['release-key']};
  assert.deepEqual(west.order.initial.on,[]);
  const edited=initialChange(received.project,input);
  const east=(await load(await save(edited,'east','ORBIT-enabled'))).project;
  assert.deepEqual(east.order,{...west.order,initial:input});
  const identical=['vehicle','devices','rules','scenarios','verification','translations','assets','sources'] as const;
  for (const key of identical) assert.deepEqual(east[key],west[key],key);
  assert.deepEqual(east.manifest,{...west.manifest,snapshot:'saved-ORBIT-enabled',workingSave:west.manifest.workingSave+1});
  assert.deepEqual(east.studio,{...west.studio,savedAt:east.studio.savedAt,
    history:[...west.studio.history,west.manifest.snapshot],initialSource:{before:west.order.initial,after:input,origin:'manual'}});
  const before=await validateProject(east);
  const stale=[...before.flows,...before.cases].filter(i=>i.status==='stale').length;
  const records=west.verification.records!.length;
  assert.equal(stale,records);
  const rerun=await validateProject(east,'all');
  assert.deepEqual(cases(rerun),['pass','pass']);
  assert.deepEqual(rerun.flows.map(f=>f.status),flows.map(f=>f.status));
  const checked=(await load(await save(rerun.project,'east','ORBIT-checked'))).project;
  const customer=previewOrder(checked);
  assert.deepEqual(customer.captions?.[0]?.words,words);
  const html=assembleCustomer(template,customer);
  // A private expectation can fail without changing one byte of the player.
  const c=structuredClone(checked.verification.cases[0]!);
  const expected=c.sequence.steps[0]!.checks[0]!.expect;
  assert.equal(expected.kind,'count');
  expected.count=2;
  const changed=editCase(checked,c);
  assert.deepEqual(cases(await validateProject(changed)),['stale','pass']);
  const different=await validateProject(changed,'all');
  assert.deepEqual(cases(different),['difference','pass']);
  assert.equal(digest(assembleCustomer(template,previewOrder(different.project))),digest(html));
  for(const secret of ['verification','private-trip',...checked.verification.cases.flatMap(c=>[c.id,c.sequence.id])])
    assert.ok(!JSON.stringify(customer).includes(secret));
  await save(different.project,'east','ORBIT-private-difference');

  const pending='west/exchange/pending-v3.cvproj';
  keep(pending,await packageSample(makeSample('pending')));
  const draft=(await load(pending,'pending')).project;
  await save(draft,'west','Pending');
  const retained=(await load(transfer('Pending'),'pending')).project;
  assert.deepEqual(retained.sources,draft.sources);
  const gap=retained.sources.pending[0]!;
  assert.equal(gap.target,'former-enable');
  assert.throws(()=>previewOrder(retained),/former-enable/);
  assert.throws(()=>reconnect(retained,gap,'entry'));
  const fixed=reconnect(retained,gap,'release-key');
  const restored=confirmSources(fixed,inspectBatch(fixed).map(r=>r.id),'合成核对表 · 使能开关');
  const repaired=(await load(await save(restored,'east','Recovered'))).project;
  assert.equal(repaired.sources.pending.length,0);
  assert.equal(previewOrder(repaired).doors[1]!.outside.requires[0]!.id,'release-key');
  const locked='east/exchange/Unsupported.cvproj';
  keep(locked,await packageSample(makeSample('unsupported')));
  const unsupported=await openEngineering(readFileSync(at(locked)),resources);
  assert.equal(unsupported.status,'protected');
  assert.ok(!('project' in unsupported));
  assert.match(unsupported.issues.join(),/split-service-v2/);
  for(const [name,hash] of originals) assert.equal(digest(readFileSync(at(name))),hash,name);
  return {originalFormat:original.sourceFormat,editableFormat:received.sourceFormat,identical,branches,records,stale,
    rechecked:cases(rerun),privateEdit:cases(different),playerDigest:digest(html),recovered:gap.target,
    protectedCapability:'split-service-v2',files:Object.fromEntries(originals)};
}
