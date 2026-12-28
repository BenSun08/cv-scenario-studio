import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport(name, { configFile: false })).module;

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
}
