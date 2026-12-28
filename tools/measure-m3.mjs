import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { runnerImport } from 'vite';

const load = async file => (await runnerImport(file, { configFile: false })).module;
const [option = '--browser', selector] = process.argv.slice(2);
const smoke = option === '--smoke';
const hash = data => createHash('sha256').update(data).digest('hex');
const read = file => readFileSync(file, 'utf8');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const { profiles } = await load('./tools/scale.ts');
const { customerLoad, profileTemplate, runScale } = await load('./tools/customer-load.ts');
const { assembleCustomer } = await load('./packages/project/src/customer.ts');
const { runBatch } = await load('./packages/scenario/src/index.ts');
const { sample, report } = await load('./tools/measurement.ts');
const { measureCustomer, stabilityCustomer } = await load('./tools/customer-performance.ts');
const key = p => p.tier + '-' + p.axis;
assert.ok(['--browser', '--smoke', '--scale', '--stability'].includes(option));
assert.ok(!selector || (option === '--scale' && profiles.some(p => key(p) === selector))
  || (option === '--browser' && selector === 'orbit'));
assert.ok(process.argv.length <= 4);
if (option === '--scale' && !selector) {
  const failures = runScale(profiles, (args, timeout) =>
    execFileSync(process.execPath, args, { stdio: 'inherit', timeout }));
  if (failures.length) console.error('Incomplete scale profiles', failures);
  process.exit(failures.length ? 1 : 0);
}
const built = 'apps/player/dist/customer/';
const template = read(built + 'template.html');
const base = 'deliverables/internal/measurements';
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(join(base, 'm3-'));
console.log('M3 evidence', dir);
const save = (name, data) => writeFileSync(join(dir, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
save('environment', {
  version: 2, started: new Date().toISOString(), source: git('rev-parse', 'HEAD'), dirty: !!git('status', '--porcelain'),
  platform: process.platform, os: release(), arch: process.arch, cpu: cpus()[0]?.model, logicalCpus: cpus().length,
  memoryBytes: totalmem(), node: process.version, template: hash(template), dependencies: hash(read('package-lock.json')),
  option, selector, tools: Object.fromEntries(['measure-m3.mjs', 'customer-performance.ts', 'customer-load.ts',
    'profile-browser.ts', 'measurement.ts', 'scale.ts'].map(name => [name, hash(read('tools/' + name))])),
});
const inputs = option === '--scale' ? profiles.filter(p => key(p) === selector) :
  smoke ? [profiles[0]] : [null];
for (const input of inputs) {
  const tag = input ? key(input) : selector ?? 'nova';
  const store = (name, data) => save(tag + '-' + name, data);
  try {
    let file = resolve(built, tag === 'orbit' ? 'orbit.html' : 'index.html');
    if (input) {
      const order = customerLoad(input);
      const html = assembleCustomer(profileTemplate(template, input.bytes), order);
      file = resolve(dir, tag + '.html');
      writeFileSync(file, html, { flag: 'wx' });
      assert.equal(hash(read(file)), hash(html));
      store('input', { input, order: hash(JSON.stringify(order)), html: hash(html), bytes: Buffer.byteLength(html) });
      const batch = [];
      for (let i = 0; i < (smoke ? 1 : 20); i++) {
        batch.push(await sample(() => {
          const runs = runBatch(order);
          assert.equal(runs.length, input.flows);
          for (const run of runs) {
            assert.equal(run.rows.length, input.steps);
            assert.ok(run.rows.every(row => row.result === 'pass'));
          }
        }, 120000));
        store('batch-' + (i + 1), batch.at(-1));
        if (!batch.at(-1).ok) break;
      }
      const measurements = report('batch', batch);
      store('batch', { measurements, peakRssKiB: process.resourceUsage().maxRSS });
      assert.ok(measurements.summary.state === (smoke ? 'incomplete' : 'measured'));
      console.log(tag, 'batch', measurements.summary, 'elapsed ms', Math.round(batch[0].ms));
    } else {
      const html = read(file);
      file = resolve(dir, tag + '.html');
      writeFileSync(file, html, { flag: 'wx' });
      assert.equal(hash(read(file)), hash(html));
      store('input', { html: hash(html), bytes: Buffer.byteLength(html) });
    }
    if (option !== '--stability') {
      const result = await measureCustomer(file, store, smoke);
      console.log(tag, 'durations (ms)', result.operations.map(r => [r.phase, r.summary]));
    }
    if (option === '--stability' || smoke) {
      const result = await stabilityCustomer(smoke ? resolve(built, 'index.html') : file, store, smoke);
      console.log('Completed rounds', result.rounds.length, 'samples', result.memory.length, 'RSS trend', result.trend);
    }
  } catch (err) {
    store('failure', { input, type: err?.name === 'AssertionError' ? 'assertion' : 'operation' });
    console.error('Measured failure', tag, err?.name, err?.message?.slice(0, 160));
    process.exitCode = 1;
  }
}
