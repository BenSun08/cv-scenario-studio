import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';
import { z } from 'zod';

const load = async file => (await runnerImport(file, { configFile: false })).module;
const { checkEntry } = await load('./tools/m3-entry-check.ts');
const { digest } = await load('./tools/m3-sample-archive.ts');
const { customerSchema } = await load('./packages/core/src/customer.ts');
const { exchangeSchema } = await load('./packages/project/src/exchange-contract.ts');
const base = 'deliverables/internal/handoffs';
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(join(base, 'm3-'));
const output = name => join(dir, name);
console.log('M3 handoff:', dir);
const report = await checkEntry(dir);
for (const [name, schema] of [['cv-customer-1', customerSchema], ['cvproj-3-data', exchangeSchema]]) {
  const json = z.toJSONSchema(schema, { io: 'input', reused: 'ref' });
  const dest = output('contract/' + name + '.schema.json');
  writeFileSync(dest, JSON.stringify(json, null, 2) + '\n', { flag: 'wx' });
  assert.deepEqual(JSON.parse(readFileSync(dest, 'utf8')), json);
}
copyFileSync('tools/m3-start.html', output('START.html'));
copyFileSync('docs/architecture/m3-exchange.md', output('contract/README.md'));
const front = readFileSync(output('START.html'), 'utf8');
const links = [...front.matchAll(/href="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(links.sort(), report.files.map(f => 'player/' + f.id + '.html').sort());
const replay = (...args) => execFileSync(process.execPath, ['tools/replay-m3.mjs', ...args], { encoding: 'utf8' });
const evidence = replay().trim().replaceAll('\\', '/').match(/M3 replay: (deliverables\/internal\/replays\/m3-[\w-]+)$/)?.[1];
assert.ok(evidence);
for (const name of ['traces.json', 'causes.txt']) copyFileSync(join(evidence, name), output('checks/' + name));
console.log(replay('--verify', output('checks/traces.json')).trim());
const manifest = [];
function visit(path) {
  for (const item of readdirSync(output(path), { withFileTypes: true })) {
    const name = path ? path + '/' + item.name : item.name;
    if (item.isDirectory()) visit(name);
    else {
      assert.ok(item.isFile() && !item.isSymbolicLink());
      assert.ok(!/metrics|observations\.json|comparison\.csv/.test(name));
      manifest.push(digest(readFileSync(output(name))) + '  ' + name);
    }
  }
}
visit('');
const sums = output('SHA256SUMS');
writeFileSync(sums, manifest.sort().join('\n') + '\n', { flag: 'wx' });
for (const row of readFileSync(sums, 'utf8').trim().split('\n')) {
  const [hash, file] = row.split('  ');
  assert.equal(hash, digest(readFileSync(output(file))));
}
for (const check of report.checks) {
  const { objects, edges, sources, textPairs } = check.coverage;
  console.log(check.file, check.state, check.gaps, { objects, edges, sources, textPairs });
}
console.log('M4-00 data check passed ·', manifest.length, 'digests verified · no editor exchange or customer release');
