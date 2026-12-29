import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';
import { sha } from './portable.mjs';

const load = async file => (await runnerImport('./' + file + '.ts',{ configFile:false })).module;

// One round trip per combined size supplements the repeated offline Studio
// timings. Include the real WebView bridge and disk. Never pool the samples.
export async function trialScale(root, workspace, trial) {
  const { profiles } = await load('tools/scale');
  const { orderLoad, verifyMeasuredSave } = await load('tools/order-load');
  const { studioResources } = await load('tools/resource-catalog');
  const { encodeEngineering } = await load('packages/project/src/engineering');
  const catalog = studioResources();
  const combined = profiles.filter(p=>p.axis==='all');
  assert.deepEqual(combined.map(p=>p.tier),['small','medium','large']);
  for (const size of combined) {
    const folder = join(workspace,size.tier);
    const dir = join(folder,'exchange');
    mkdirSync(dir,{recursive:true});
    const original = join(dir,'原件.cvproj');
    const bytes = await encodeEngineering(await orderLoad(size),catalog);
    const expected = sha(bytes);
    writeFileSync(original,bytes,{flag:'wx'});
    console.log('M4 Windows scale input',size.tier,'bytes',bytes.length,'SHA-256',expected);
    const indexed = await trial(root,folder,'orders-scale');
    assert.equal(sha(readFileSync(original)),expected,'The exchange input changed');
    const saved = join(folder,'orders');
    const copies = readdirSync(saved).filter(name=>name.endsWith('.cvproj'));
    assert.equal(copies.length,1,'Need one manually saved copy');
    const file = readFileSync(join(saved,copies[0]));
    await verifyMeasuredSave(size,file,catalog);
    console.log('M4 Windows scale verified',size.tier,'startup through index ms',indexed,
      'saved bytes',file.length,'SHA-256',sha(file));
  }
}
