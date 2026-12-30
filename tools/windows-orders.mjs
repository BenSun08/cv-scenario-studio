import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport(name, { configFile: false })).module;

// Manual and automatic saves are siblings. Recovery must descend from
// the selected automatic copy while retaining everything the user edited.
export function verifyRecovery(manual, automatic, recovered) {
  assert.equal(new Set([manual,automatic,recovered].map(p=>p.manifest.snapshot)).size, 3);
  assert.deepEqual(automatic, {
    ...manual, manifest: { ...manual.manifest, snapshot: automatic.manifest.snapshot },
    studio: { ...manual.studio, savedAt: automatic.studio.savedAt },
  });
  assert.deepEqual(recovered, {
    ...automatic, manifest: { ...automatic.manifest, snapshot: recovered.manifest.snapshot,
      workingSave: automatic.manifest.workingSave + 1 },
    studio: { ...automatic.studio, history: [...automatic.studio.history, automatic.manifest.snapshot],
      savedAt: recovered.studio.savedAt },
  });
}

export function readRuleCopy(dir, input) {
  assert.deepEqual(readFileSync(join(dir,'ORBIT-417.cvproj')),input,'Changed original');
  const names = readdirSync(dir).filter(n=>n.endsWith('.cvproj') && n!=='ORBIT-417.cvproj');
  assert.equal(names.length,1,'Expected one manual save');
  assert.match(names[0],/^ORBIT-417-save-/);
  const copy = readFileSync(join(dir,names[0]));
  assert.ok(!copy.equals(input),'The saved order is unchanged');
  return copy;
}

// Exercise the actual packaged editor against a fresh synthetic workspace.
// Keep an independent byte comparison in addition to UI Automation.
export async function trialOrders(root, workspace, trial) {
  const { makeSample, sampleResources } = await load('./tools/m3-sample.ts');
  const { packageSample } = await load('./tools/m3-sample-archive.ts');
  const { openEngineering } = await load('./packages/project/src/engineering.ts');
  const input = makeSample();
  const file = await packageSample(input);
  const dir = join(workspace, 'orders');
  const original = join(dir, 'ORBIT-417.cvproj');
  mkdirSync(dir, { recursive: true });
  writeFileSync(original, file, { flag: 'wx' });
  const ms = await trial(root, workspace, 'orders');
  assert.deepEqual(readFileSync(original), file);
  const copies = readdirSync(dir).filter(name => name.startsWith('ORBIT-417-save-') && name.endsWith('.cvproj'));
  assert.equal(copies.length, 1);
  const opened = await openEngineering(readFileSync(join(dir, copies[0])), sampleResources());
  assert.equal(opened.sourceFormat, 4);
  assert.equal(opened.status, 'ready');
  const { manifest, studio, ...parts } = opened.project;
  assert.equal(manifest.id, input.manifest.id);
  assert.equal(manifest.workingSave, 10);
  assert.deepEqual(studio.history, [input.manifest.snapshot]);
  assert.deepEqual({ ...parts, manifest: input.manifest }, { ...input, order: { ...input.order, note: 'M4-REHEARSAL' } });
  console.log('M4 verified M3 original, Studio readback and independent format 4 copy. First open control (ms)', ms);

  const rules = workspace + '规则';
  const folder = join(rules,'orders');
  mkdirSync(folder,{recursive:true});
  writeFileSync(join(folder,'ORBIT-417.cvproj'), file, { flag: 'wx' });
  await trial(root,rules,'orders-rules');
  const before = await openEngineering(file,sampleResources());
  const after = await openEngineering(readRuleCopy(folder,file),sampleResources());
  assert.equal(before.sourceFormat,3);
  assert.equal(before.status,'ready');
  assert.equal(after.sourceFormat,4);
  assert.equal(after.status,'ready');
  assert.equal(after.project.manifest.workingSave,10);
  assert.deepEqual(after.project.studio.history,[input.manifest.snapshot]);
  const { checkRevision } = await load('./tools/m5-traces.ts');
  const checkedRule = checkRevision(before.project,after.project,true);
  assert.deepEqual(checkedRule.branches.map(b=>b.observed),[true,true]);
  console.log('M5 verified ORBIT L1/L2, W2 and G2, isolated preview, preserved expectations, 3000 vs 4100 and both branches after readback');

  const from = workspace + '甲';
  const to = workspace + '乙';
  mkdirSync(join(from, 'orders'), { recursive: true });
  mkdirSync(join(to, 'exchange'), { recursive: true });
  const path = join(from, 'orders', 'BASE.cvproj');
  writeFileSync(path, file, { flag: 'wx' });
  await trial(root, from, 'orders-enable');
  assert.deepEqual(readFileSync(path), file);
  const shared = readdirSync(join(from, 'exchange')).filter(name => name.startsWith('ORBIT-417-'));
  assert.equal(shared.length, 1);
  const bytes = readFileSync(join(from, 'exchange', shared[0]));
  const checked = await openEngineering(bytes, sampleResources());
  assert.equal(checked.status, 'ready');
  const expected = structuredClone(input);
  expected.order.initial.on.push('release-key');
  const { manifest: next, studio: edits, ...payload } = checked.project;
  assert.deepEqual({ ...payload, manifest: expected.manifest }, expected);
  assert.deepEqual(next, { ...expected.manifest, format: 4, minimumReader: 4,
    workingSave: 10, snapshot: next.snapshot });
  assert.deepEqual(edits.history, [input.manifest.snapshot]);
  assert.deepEqual(readFileSync(join(from, 'orders', shared[0])), bytes);
  const transferred = join(to, 'exchange', '同事发来的工程.cvproj');
  writeFileSync(transferred, bytes, { flag: 'wx' });
  await trial(root, to, 'orders-receive');
  assert.deepEqual(readFileSync(transferred), bytes);
  assert.deepEqual(readdirSync(join(to, 'orders')), []);
  console.log('TEST-015 two workspaces, enable only, player and D3, all other members identical, originals untouched');

  const recovery = readdirSync(join(from,'recovery')).filter(n=>n.endsWith('.cvproj'));
  assert.equal(recovery.length,1);
  const data = readFileSync(join(from,'recovery',recovery[0]));
  const automatic = await openEngineering(data,sampleResources());
  assert.equal(automatic.status,'ready');
  const selected = join(to,'recovery',recovery[0]);
  writeFileSync(selected,data,{flag:'wx'});
  await trial(root,to,'orders-restore');
  const results = readdirSync(join(to,'orders')).filter(n=>n.endsWith('.cvproj'));
  assert.equal(results.length,1);
  const restored = await openEngineering(readFileSync(join(to,'orders',results[0])),sampleResources());
  assert.equal(restored.status,'ready');
  verifyRecovery(checked.project,automatic.project,restored.project);
  assert.deepEqual(readFileSync(selected),data);
  assert.deepEqual(readFileSync(transferred),bytes);
  assert.deepEqual(readFileSync(path),file);
  console.log('M4 verified automatic recovery to a new working copy, independent ancestry and unchanged inputs');
}
