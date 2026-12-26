import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { cpus, release, totalmem } from 'node:os';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const load = async name => (await runnerImport('./tools/' + name + '.ts', { configFile: false })).module;
const [mode = '--all', index, file] = process.argv.slice(2);

if (mode === '--profile') {
  const { profile } = await load('profile');
  process.stdout.write(JSON.stringify(await profile(Number(index))));
} else if (mode === '--replay' && index === '--verify') {
  assert.ok(file && statSync(file).size <= 1024 * 1024, 'Need a local synthetic replay under 1 MiB');
  const { verifyReplay } = await load('replay');
  let verified = false;
  try { verified = verifyReplay(JSON.parse(readFileSync(file, 'utf8'))); } catch { /* reject */ }
  assert.ok(verified, 'Evidence differs from the fixed synthetic replays');
  console.log('R1, R2, R3 and R3-retime replayed with identical inputs, events, retries and decisions');
} else {
  assert.ok(['--replay', '--scale', '--browser', '--all', '--stability'].includes(mode) && !index);
  const base = 'deliverables/internal/measurements';
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, 'm2-'));
  console.log('M2 evidence:', dir);
  const save = (name, data) => writeFileSync(join(dir, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  const { replay } = await load('replay');
  const records = replay();
  save('replay', records);
  console.log('Replayed', records.map(c => c.name).join(', '));
  if (mode !== '--replay') {
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
    const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
    const { demo } = await load('profile');
    const sample = await demo();
    save('environment', {
      version: 1, started: new Date().toISOString(), source: git('rev-parse', 'HEAD'),
      dirty: !!git('status', '--porcelain'), platform: process.platform, os: release(), arch: process.arch,
      cpu: cpus()[0]?.model, logicalCpus: cpus().length, memoryBytes: totalmem(), node: process.version,
      studio: hash('apps/studio/dist/index.html'), player: hash('apps/player/dist/index.html'),
      dependencies: hash('package-lock.json'), sample,
      tools: Object.fromEntries(['measure.mjs', 'measurement.ts', 'profile.ts', 'profile-browser.ts', 'replay.ts',
        'scale.ts', 'stability.ts'].map(name => [name, hash('tools/' + name)])),
    });
    const check = operations => {
      for (const { phase, summary } of operations) {
        if (summary.state !== 'measured') {
          console.error(phase, summary);
          process.exitCode = 1;
        }
      }
    };
    if (mode === '--stability') {
      const { stability } = await load('stability');
      await stability(sample, save);
    } else if (mode !== '--browser') {
      const { profiles } = await load('scale');
      for (const [i, input] of profiles.entries()) {
        const key = 'scale-' + input.tier + '-' + input.axis;
        // One fresh Node process per profile keeps the RSS high-water marks independent.
        try {
          const res = JSON.parse(execFileSync(process.execPath, ['tools/measure.mjs', '--profile', String(i)],
            { encoding: 'utf8', timeout: 15 * 60 * 1000, stdio: ['ignore', 'pipe', 'pipe'] }));
          assert.deepEqual(res.input, input);
          save(key, res);
          check(res.operations);
          console.log(key, 'P95 ms', res.operations.map(o => Math.round(o.summary.p95 ?? -1)), 'bytes', res.zipBytes);
        } catch {
          save(key + '-failure', { input, state: 'failed', code: 'process' });
          process.exitCode = 1;
        }
      }
    }
    if (mode === '--all' || mode === '--browser') {
      const { browserProfile } = await load('profile-browser');
      await browserProfile(sample, (key, data) => {
        save(key, data);
        check(data.operations);
        if (data.issues) process.exitCode = 1;
        console.log(key, data.operations.map(o => [o.phase, Math.round(o.summary.p95 ?? o.summary.max ?? -1)]));
      });
    }
  }
}
