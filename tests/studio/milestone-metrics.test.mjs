import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { run } from '../../tools/milestone-metrics.mjs';

const baseline = 'a'.repeat(40);
const handoff = 'b'.repeat(40);
const start = '2026-01-01T00:00:00.000Z';
const end = '2026-01-01T00:00:05.000Z';
const tracker = `- [x] **M3-01** example
  - [x] **M3-01a** child
- [ ] **M3-02** example
- [ ] **M4-00** checkpoint
- [ ] **M4-01** example`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'milestone-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const invoke = (command, id) => run(dir, command, id, tracker,
    command === 'start' ? baseline : handoff, command === 'start' ? start : end);
  const read = name => readFileSync(join(dir, name), 'utf8');
  const write = (name, data) => writeFileSync(join(dir, name), JSON.stringify(data));
  invoke('start', 'M3');
  const draft = JSON.parse(read('m3-metrics/observations.json'));
  function finish() {
    write('m3-metrics/observations.json', draft);
    invoke('finish', 'M3');
    return JSON.parse(read('m3-metrics/metrics.json'));
  }
  return { dir, invoke, read, write, draft, finish };
}

function observed(t) {
  const f = fixture(t);
  Object.assign(f.draft, {
    scope: 'synthetic example', sources: ['test log'], gaps: ['CI time unavailable'],
    tasks: {
      'M3-01': { status: 'full', evidence: 'case A' },
      'M3-02': { status: 'conditional', evidence: 'case B, approved exception' },
    },
    requests: [{ evidence: 'question 1', unnecessary_approval: true }],
    unnecessary_stops: [], recoveries: [],
    regressions: [{ evidence: 'baseline vs new', open: false }],
    false_completions: [{ task: 'M3-01', evidence: 'early tick, then retest', open: false }],
  });
  Object.assign(f.draft.usage, { input_tokens: 20, cached_input_tokens: 15, output_tokens: 3 });
  return f;
}

test('start inventories only parent tasks, does not infer completion and protects existing evidence', t => {
  const { draft, invoke, dir } = fixture(t);
  assert.deepEqual(Object.keys(draft.tasks), ['M3-01', 'M3-02']);
  assert.equal(draft.tasks['M3-01'].status, null);
  assert.equal(draft.requests, null);
  assert.throws(() => invoke('start', 'M3'));
  assert.throws(() => invoke('start', '../M3'));
  assert.throws(() => invoke('finish', 'M3'));
  assert.ok(!existsSync(join(dir, 'm3-metrics/metrics.json')));
  invoke('start', 'M4');
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(join(dir, 'm4-metrics/observations.json'))).tasks), ['M4-01']);
});

test('reject missing evidence, denominator drift, double counting and inconsistent usage', t => {
  const { draft, finish, dir } = observed(t);
  for (const corrupt of [
    d => { d.tasks['M3-01'].evidence = ''; },
    d => { delete d.tasks['M3-02']; },
    d => { d.false_completions.push(d.false_completions[0]); },
    d => { d.false_completions[0].open = true; },
    d => { d.usage.cached_input_tokens = 21; },
    d => { d.usage.jobs = -1; },
    d => { d.recoveries = [{ failed: true }]; },
    d => { d.requests = null; d.gaps = []; },
  ]) {
    const saved = structuredClone(draft);
    corrupt(draft);
    assert.throws(finish);
    assert.ok(!existsSync(join(dir, 'm3-metrics/metrics.json')));
    Object.assign(draft, saved);
  }
});

test('finish produces nine rows, counts corrected issues, preserves missing values and freezes the window', t => {
  const { finish, read, invoke } = observed(t);
  const report = finish();
  assert.equal(report.baseline, baseline);
  assert.equal(report.handoff, handoff);
  const metrics = report.metrics;
  assert.equal(Object.keys(metrics).length, 9);
  assert.equal(metrics['Autonomous Completion'].fully_evidenced_without_platform_exception, 1);
  assert.equal(metrics['Unnecessary Approvals'].observed_human_requests, 1);
  assert.equal(metrics['Recovery Failures'].new_session_failures, null);
  assert.equal(metrics.Regression.confirmed_introduced, 1);
  assert.equal(metrics['False Completion'].count, 1);
  assert.equal(metrics.Rework.post_acceptance_count, null);
  assert.equal(metrics.Usage.tokens.total_tokens, 23);
  assert.equal(metrics.Usage.time.wall_ms, 5000);
  assert.equal(read('m3-metrics/metrics.csv').trim().split('\n').length, 10);
  assert.throws(() => invoke('finish', 'M3'));
  assert.deepEqual(JSON.parse(read('m3-metrics/metrics.json')), report);
});

test('compare reads legacy M2 without rewriting it, skips drafts and separates dated owner follow-up', t => {
  const { dir, draft, finish, invoke, read, write } = observed(t);
  draft.recoveries = [{ failed: false, evidence: 'new session resumed' }];
  draft.unnecessary_stops = null;
  draft.gaps.push('stop history unavailable');
  const legacy = finish();
  delete legacy.schema_version;
  legacy.milestone = 'M2';
  legacy.metrics['Autonomous Completion'].conditional = ['M2-02'];
  legacy.evidence = { tracked_parent_ids: ['M2-01', 'M2-02'] };
  mkdirSync(join(dir, 'm2-metrics'));
  write('m2-metrics/metrics.json', legacy);
  invoke('start', 'M4');
  invoke('compare');
  const comparison = () => read('milestone-comparison.csv').trim().split(/\r?\n/);
  const [header, m2, m3] = comparison();
  assert.equal(comparison().length, 3);
  assert.match(m2, /^M2,/);
  assert.match(m3, /^M3,/);
  const cell = key => comparison()[2].split(',')[header.split(',').indexOf(key)];
  assert.equal(cell('recovery_failures'), '0');
  assert.equal(cell('unnecessary_stops'), '');
  assert.equal(cell('rework'), '');
  const followUp = { accepted_at: end, observed_through: start, evidence: 'acceptance', rework: { 'M3-01': 'redo A' } };
  write('m3-metrics/acceptance.json', followUp);
  assert.throws(() => invoke('compare'));
  assert.equal(comparison()[2], m3);
  followUp.observed_through = '2026-01-15T00:00:00Z';
  write('m3-metrics/acceptance.json', followUp);
  invoke('compare');
  assert.equal(cell('rework'), '1');
  assert.equal(comparison()[1], m2);
  assert.equal(read('m2-metrics/metrics.json'), JSON.stringify(legacy));
  assert.equal(JSON.parse(read('m3-metrics/metrics.json')).metrics.Rework.post_acceptance_count, null);
});

test('owner acceptance already evidenced at handoff and measured costs survive comparison', t => {
  const { write, draft, finish, read } = observed(t);
  write('m3-metrics/acceptance.json', { accepted_at: start, observed_through: end, evidence: 'signed off', rework: {} });
  Object.assign(draft.usage, { billed_cost: 1.25, currency: 'USD' });
  const report = finish();
  assert.equal(report.metrics.Rework.owner_acceptance, 'accepted');
  assert.equal(report.metrics.Rework.post_acceptance_count, 0);
  assert.ok(read('m3-metrics/metrics.csv').includes('Rework,0'));
  assert.ok(read('milestone-comparison.csv').includes('1.25,USD'));
});

test('an invalid follow-up cannot leave a partial snapshot', t => {
  const { dir, write, finish } = observed(t);
  write('m3-metrics/acceptance.json', { accepted_at: start, observed_through: end, evidence: 'signed off', rework: { 'M3-01a': 'child' } });
  assert.throws(finish);
  assert.ok(!existsSync(join(dir, 'm3-metrics/metrics.json')));
  assert.ok(!existsSync(join(dir, 'm3-metrics/metrics.csv')));
});

test('metrics remain consistent with the two guides and comparison uses the parent denominator', t => {
  const { finish, read } = observed(t);
  const report = finish();
  for (const path of ['AGENTS.md', 'docs/qa/milestone-metrics.md']) {
    const guide = readFileSync(path, 'utf8');
    for (const name of Object.keys(report.metrics)) assert.ok(guide.includes('| ' + name + ' |'), name);
  }
  const [header, data] = read('milestone-comparison.csv').trim().split(/\r?\n/);
  assert.equal(data.split(',')[header.split(',').indexOf('fully_evidenced_pct')], '50');
});

test('compare rejects unsupported versions, invalid denominators and a false zero without samples', t => {
  const { finish, invoke, write, read } = observed(t);
  const report = finish();
  const original = read('milestone-comparison.csv');
  for (const change of [
    d => { d.schema_version = 2; },
    d => { d.metrics['Autonomous Completion'].total = 1; },
    d => { d.metrics['Recovery Failures'].new_session_failures = 0; },
    d => { d.metrics['Unnecessary Approvals'].observed_human_requests = 2; },
  ]) {
    const invalid = structuredClone(report);
    change(invalid);
    write('m3-metrics/metrics.json', invalid);
    assert.throws(() => invoke('compare'));
    assert.equal(read('milestone-comparison.csv'), original);
  }
});
