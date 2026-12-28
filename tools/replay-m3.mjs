import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runnerImport } from 'vite';

const load = async path => (await runnerImport(path, { configFile: false })).module;
const { regressionCase } = await load('./tools/m3-cases.ts');
const { DemoRun, replay } = await load('./packages/scenario/src/index.ts');
const modes = ['next', 'step', 'realtime', 'accelerated', 'fast', 'batch'];
const reports = [];
const lines = ['SIM3.1 · logical milliseconds · deterministic adapters: ' + modes.join(', '),
  'Physical speaker output is not measured by this replay.', ''];
for (const id of ['R1', 'R2', 'R3', 'R3-no-door', 'R3-no-repeat', 'R3-retime', 'TEST-013']) {
  const order = regressionCase(id);
  const first = replay(order, id, modes[0]);
  for (const mode of modes.slice(1)) assert.deepEqual(replay(order, id, mode), first);
  const difference = ['R1', 'R2', 'R3-retime'].includes(id);
  assert.equal(first.rows.at(-1).result, difference ? 'difference' : 'pass');
  const run = new DemoRun(order, id);
  run.advance(20000);
  const attempts = [first];
  if (difference) {
    run.retry();
    run.advance(20000);
    assert.equal(run.summary.difference, 1);
    assert.deepEqual(run.rows, first.rows);
    assert.deepEqual(run.engine.events.map(e => ({ ...e, attempt: 1 })), first.trace.events);
    attempts.push({ rows: run.rows, trace: run.engine.trace(), timeouts: run.timeouts });
  }
  reports.push({ id, order, modes, attempts });
  for (const [attempt, { rows, trace }] of attempts.entries()) {
    lines.push(id + ' · attempt ' + (attempt + 1));
    for (const e of trace.events) {
      const value = e.value === null ? '' : ' ' + JSON.stringify(e.value);
      lines.push('  ' + String(e.at).padStart(6) + ' ms  #' + e.id + '  ' + (e.step ?? '—') +
        '/' + e.command + '  ' + e.subject + ' ' + e.kind + value +
        (e.parents.length ? '  ← #' + e.parents.join(', #') : ''));
    }
    for (const row of rows) for (const check of row.checks) {
      const expected = order.flows[0].steps.find(s => s.id === row.step).checks.find(c => c.id === check.id).expect;
      lines.push('  ' + row.step + ' · ' + row.result + ' · ' + check.reason + ' at ' + check.at +
        ' ms · actual ' + check.actual + ' · expected ' + JSON.stringify(expected));
    }
    lines.push('');
  }
}
const [option, path] = process.argv.slice(2);
if (option === '--verify' && path) {
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), reports);
  console.log('Seven original cases and retry branches reproduced across six adapters');
} else {
  assert.equal(option, undefined);
  const base = 'deliverables/internal/replays';
  mkdirSync(base, { recursive: true });
  const directory = mkdtempSync(join(base, 'm3-'));
  writeFileSync(join(directory, 'traces.json'), JSON.stringify(reports, null, 2) + '\n', { flag: 'wx' });
  writeFileSync(join(directory, 'causes.txt'), lines.join('\n'), { flag: 'wx' });
  console.log('M3 replay:', directory);
}
