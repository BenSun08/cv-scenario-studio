import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const create = (path, data) => writeFileSync(path, data, { flag: 'wx', mode: 0o600 });
const text = value => typeof value === 'string' && value.trim().length > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const timestamp = value => text(value) && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const usageKeys = ['input_tokens', 'cached_input_tokens', 'output_tokens', 'workflow_runs',
  'attempts_including_retries', 'jobs', 'job_seconds_sum', 'explicit_wait_ms'];

function parents(tracker, id) {
  const ids = [...tracker.matchAll(/^- \[[ x]\] \*\*(M\d+-(?!00)\d\d)\*\*/gm)]
    .map(match => match[1]).filter(task => task.startsWith(id + '-'));
  assert(ids.length && new Set(ids).size === ids.length, 'Missing or duplicate parent tasks');
  return ids;
}

function draft(milestone, baseline, start, ids) {
  return {
    milestone, baseline, start, scope: null, sources: [], gaps: [],
    tasks: Object.fromEntries(ids.map(id => [id, { status: null, evidence: null }])),
    requests: null, unnecessary_stops: null, recoveries: null, regressions: null, false_completions: null,
    usage: Object.fromEntries([...usageKeys, 'billed_cost', 'currency'].map(key => [key, null])),
  };
}

function summarize(data, ids, handoff, end) {
  const { milestone, baseline, start, scope, sources, gaps, tasks, usage } = data;
  const wall = Date.parse(end) - Date.parse(start);
  assert(timestamp(start) && timestamp(end) && count(wall), 'Invalid measurement window');
  assert([baseline, handoff].every(sha => /^[a-f0-9]{40}$/.test(sha)), 'Expected full commit IDs');
  assert(text(scope) && sources.length && sources.every(text), 'Provide scope and evidence sources');
  assert(Array.isArray(gaps) && gaps.every(text), 'Invalid evidence gaps');
  assert.deepEqual(Object.keys(tasks).sort(), [...ids].sort(), 'Parent task list changed');
  for (const id of ids) {
    assert(['full', 'conditional', 'open'].includes(tasks[id].status) && text(tasks[id].evidence), id + ' needs status and evidence');
  }
  const full = ids.filter(id => tasks[id].status === 'full');
  const conditional = ids.filter(id => tasks[id].status === 'conditional');

  function events(key, flag) {
    const list = data[key];
    if (list === null && gaps.length) return null;
    assert(Array.isArray(list) && list.every(e => text(e.evidence) && (!flag || typeof e[flag] === 'boolean')),
      key + ' needs evidence and classification, or null with a gap');
    return list;
  }
  const requests = events('requests', 'unnecessary_approval');
  const stops = events('unnecessary_stops');
  const recoveries = events('recoveries', 'failed');
  const regressions = events('regressions', 'open');
  const falseClaims = events('false_completions', 'open');
  const claimed = falseClaims?.map(e => e.task) ?? null;
  assert(!claimed || new Set(claimed).size === claimed.length, 'Count each false completion once');
  for (const { task, open } of falseClaims ?? []) {
    assert(ids.includes(task) && (!open || tasks[task].status === 'open'), 'Invalid or unresolved claim ' + task);
  }
  for (const key of usageKeys) {
    assert(count(usage[key]) || (usage[key] === null && gaps.length), key + ' needs a count or gap');
  }
  const { input_tokens, cached_input_tokens, output_tokens, explicit_wait_ms, billed_cost, currency, ...ci } = usage;
  assert(input_tokens === null || cached_input_tokens <= input_tokens, 'Cached tokens exceed input');
  assert(explicit_wait_ms <= wall, 'Wait exceeds elapsed time');
  assert(ci.attempts_including_retries === null || ci.attempts_including_retries >= ci.workflow_runs, 'Missing CI attempts');
  const total_tokens = input_tokens === null || output_tokens === null ? null : input_tokens + output_tokens;
  return {
    schema_version: 1, milestone, baseline, handoff, scope, measurement_cutoff: end,
    metrics: {
      'Autonomous Completion': {
        unit: 'parent_task', total: ids.length, completed_in_authorized_scope: full.length + conditional.length,
        fully_evidenced_without_platform_exception: full.length, conditional,
      },
      'Human Interventions': { requests: requests?.length ?? null },
      'Unnecessary Approvals': { observed_human_requests: requests?.filter(e => e.unnecessary_approval).length ?? null },
      'Unnecessary Stops': { observed: stops?.length ?? null },
      'Recovery Failures': {
        new_session_samples: recoveries?.length ?? null,
        new_session_failures: recoveries?.length ? recoveries.filter(e => e.failed).length : null,
      },
      Regression: {
        confirmed_introduced: regressions?.length ?? null,
        open_confirmed_at_handoff: regressions?.filter(e => e.open).length ?? null,
      },
      'False Completion': {
        during_implementation: claimed, count: claimed?.length ?? null,
        unresolved_at_technical_handoff: falseClaims?.filter(e => e.open).length ?? null,
      },
      Rework: { owner_acceptance: 'pending', post_acceptance_count: null },
      Usage: { billed_cost, currency, time: { start, end, wall_ms: wall, explicit_wait_ms },
        tokens: { input_tokens, cached_input_tokens, output_tokens, total_tokens }, ci },
    },
    evidence: { tracked_parent_ids: ids, observations: data },
  };
}

// The original M2 report is a read-only source with the same nine metric names.
function row(report, acceptance = report.evidence.acceptance) {
  const { milestone, measurement_cutoff, metrics: m, evidence } = report;
  assert(report.schema_version === 1 || (milestone === 'M2' && report.schema_version === undefined),
    'Unsupported metrics version for ' + milestone);
  const completion = m['Autonomous Completion'];
  const recovery = m['Recovery Failures'];
  const { time, tokens, ci, billed_cost, currency = null } = m.Usage;
  assert((billed_cost === null && currency === null) ||
    (Number.isFinite(billed_cost) && billed_cost >= 0 && /^[A-Z]{3}$/.test(currency)), 'Invalid cost or currency');
  assert(timestamp(measurement_cutoff) && completion.total > 0 && completion.total === evidence.tracked_parent_ids.length);
  assert(new Set(evidence.tracked_parent_ids).size === completion.total, 'Duplicate parent tasks');
  assert(completion.fully_evidenced_without_platform_exception + completion.conditional.length === completion.completed_in_authorized_scope);
  let rework = m.Rework.post_acceptance_count;
  if (acceptance !== undefined) {
    const { accepted_at, observed_through, evidence: source, rework: items } = acceptance;
    assert(timestamp(accepted_at) && timestamp(observed_through) && Date.parse(accepted_at) <= Date.parse(observed_through),
      'Invalid acceptance dates');
    assert(text(source) && items && typeof items === 'object' && !Array.isArray(items), 'Missing acceptance evidence');
    for (const [task, note] of Object.entries(items)) {
      assert(evidence.tracked_parent_ids.includes(task) && text(note), 'Invalid rework entry ' + task);
    }
    rework = Object.keys(items).length;
  }
  const values = {
    parents: completion.total, fully_evidenced: completion.fully_evidenced_without_platform_exception,
    conditional: completion.conditional.length, authorized_completed: completion.completed_in_authorized_scope,
    requests: m['Human Interventions'].requests, unnecessary_approvals: m['Unnecessary Approvals'].observed_human_requests,
    unnecessary_stops: m['Unnecessary Stops'].observed, recovery_samples: recovery.new_session_samples,
    recovery_failures: recovery.new_session_failures, regressions: m.Regression.confirmed_introduced,
    regressions_open: m.Regression.open_confirmed_at_handoff, false_completions: m['False Completion'].count,
    false_open: m['False Completion'].unresolved_at_technical_handoff, rework,
    wall_ms: time.wall_ms, wait_ms: time.explicit_wait_ms, input_tokens: tokens.input_tokens,
    cached_input_tokens: tokens.cached_input_tokens, output_tokens: tokens.output_tokens, total_tokens: tokens.total_tokens,
    ci_runs: ci.workflow_runs, ci_attempts: ci.attempts_including_retries, jobs: ci.jobs, job_seconds_sum: ci.job_seconds_sum,
  };
  for (const [key, value] of Object.entries(values)) assert(value === null || count(value), 'Invalid ' + key);
  assert(count(values.fully_evidenced) && values.authorized_completed <= values.parents, 'Invalid completion count');
  for (const [subset, total] of [['unnecessary_approvals', 'requests'], ['regressions_open', 'regressions'],
    ['false_open', 'false_completions'], ['recovery_failures', 'recovery_samples']]) {
    assert(values[subset] === null || (values[total] !== null && values[subset] <= values[total]), 'Invalid ' + subset);
  }
  assert(values.recovery_samples || values.recovery_failures === null, 'No recovery sample');
  return { milestone, schema_version: 1, cutoff: measurement_cutoff, ...values,
    fully_evidenced_pct: Number((100 * values.fully_evidenced / values.parents).toFixed(2)), billed_cost, currency,
    owner_acceptance: acceptance ? 'accepted' : 'pending',
    accepted_at: acceptance?.accepted_at ?? null, rework_as_of: acceptance?.observed_through ?? null };
}

function compare(dir) {
  const rows = [];
  for (const folder of readdirSync(dir).filter(s => /^m[1-9]\d*-metrics$/.test(s))) {
    const file = join(dir, folder, 'metrics.json');
    if (!existsSync(file)) continue;
    const report = read(file);
    assert.equal(report.milestone, folder.split('-')[0].toUpperCase());
    const followUp = join(dir, folder, 'acceptance.json');
    rows.push(row(report, existsSync(followUp) ? read(followUp) : undefined));
  }
  assert(rows.length, 'No completed milestone reports');
  rows.sort((a, b) => Number(a.milestone.slice(1)) - Number(b.milestone.slice(1)));
  const table = [Object.keys(rows[0]), ...rows.map(r => Object.values(r))];
  writeFileSync(join(dir, 'milestone-comparison.csv'), '\uFEFF' + table.map(r => r.join(',') + '\r\n').join(''), { mode: 0o600 });
}

export function run(dir, command, id, tracker, commit, now) {
  if (command === 'compare' && !id) return compare(dir);
  assert(['start', 'finish'].includes(command) && /^M[1-9]\d*$/.test(id), 'Expected start M<n>, finish M<n> or compare');
  const folder = join(dir, id.toLowerCase() + '-metrics');
  const file = join(folder, 'observations.json');
  const ids = parents(tracker, id);
  if (command === 'start') {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    mkdirSync(folder, { mode: 0o700 });
    return create(file, JSON.stringify(draft(id, commit, now, ids), null, 2) + '\n');
  }
  const data = read(file);
  assert.equal(data.milestone, id);
  const report = summarize(data, ids, commit, now);
  const followUp = join(folder, 'acceptance.json');
  if (existsSync(followUp)) report.evidence.acceptance = read(followUp);
  const r = row(report);
  if (r.accepted_at) {
    assert(Date.parse(r.rework_as_of) <= Date.parse(now), 'Future acceptance evidence');
    report.metrics.Rework = { owner_acceptance: 'accepted', post_acceptance_count: r.rework };
  }
  const format = value => value ?? '未知';
  const results = [
    '充分 ' + r.fully_evidenced + '/' + r.parents + '，有条件 ' + r.conditional + '，授权范围完成 ' + r.authorized_completed,
    format(r.requests), format(r.unnecessary_approvals), format(r.unnecessary_stops),
    r.recovery_samples === 0 ? '无新会话样本' : format(r.recovery_failures) + '/' + format(r.recovery_samples),
    format(r.regressions) + '，未关闭 ' + format(r.regressions_open),
    format(r.false_completions) + '，未纠正 ' + format(r.false_open),
    r.rework ?? '待验收，后续见横向对比表',
    r.wall_ms + ' ms，' + format(r.total_tokens) + ' tokens，CI ' + format(r.job_seconds_sum) + ' 秒',
  ];
  const rows = Object.keys(report.metrics).map((name, i) => name + ',' + results[i]);
  assert(!existsSync(join(folder, 'metrics.json')), 'Handoff already recorded');
  create(join(folder, 'metrics.csv'), '\uFEFFMetric,记录内容\r\n' + rows.join('\r\n') + '\r\n');
  create(join(folder, 'metrics.json'), JSON.stringify(report, null, 2) + '\n');
  compare(dir);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, id, ...extra] = process.argv.slice(2);
  assert(!extra.length, 'Unexpected arguments');
  const dir = 'deliverables/internal';
  if (command === 'compare') run(dir, command, id);
  else run(dir, command, id, readFileSync('docs/planning/todo.md', 'utf8'),
    execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), new Date().toISOString());
  console.log(command === 'start' ? dir + '/' + id.toLowerCase() + '-metrics/observations.json' : dir + '/milestone-comparison.csv');
}
