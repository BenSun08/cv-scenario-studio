import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { byId, parseCustomer, parseCustomerPayload, type Customer } from '@cv/core';
import { assembleCustomer } from '@cv/project';
import { DemoRun, replay } from '@cv/scenario';
import { inspectSample, projectSample, type ExchangeSample } from '../packages/project/src/exchange';
import type { Mapping } from '../packages/project/src/exchange-map';
import { independentOrder } from './independent-order';
import { customerOrder } from './customer-orders';
import { makeSample, sampleResources, variants } from './m3-sample';
import { digest, packageSample, verifySampleBytes } from './m3-sample-archive';

const path = 'apps/player/dist/customer';
const pointer = (value: unknown, at: string) => {
  let v = value;
  if (at) for (const key of at.slice(1).split('/')) {
    assert.ok(v !== null && typeof v === 'object' && Object.hasOwn(v, key), 'Missing pointer ' + at);
    v = (v as Record<string, unknown>)[key];
  }
  return v;
};

// A valid JSON Pointer can still describe a different door or button.
// Check flattened fields against their containing or bound identity.
// These three fixed fixtures share the same destinations even when blocked.
function checkDestinations(p: ExchangeSample, entries: Mapping[]) {
  const paths = (id: string) => byId(entries, id).customer;
  const check = (id: string, parent: string, fields: string[]) => {
    const roots = paths(parent);
    assert.equal(roots.length, 1, parent);
    assert.deepEqual([...paths(id)].sort(), fields.map(field => roots[0] + '/' + field).sort(), id);
  };
  for (const d of p.vehicle.doors) for (const leaf of d.leaves) check(leaf.id, d.id, ['kind']);
  for (const s of p.devices.sensors) check(s.id, s.door, ['sensor']);
  for (const b of p.devices.buttons) check(b.mountId, b.id, ['door', 'mount', 'height', 'u', 'leaf']);
  for (const a of p.rules.inputs) check(a.id, a.button, ['group']);
  for (const policy of p.rules.policies) {
    check(policy.id, policy.door, Object.keys(policy).filter(k => !['id', 'door', 'sensorId'].includes(k)));
  }
  for (const g of p.rules.groups) if (g.sound) check(g.sound.id, g.id, ['sound']);
  for (const t of p.translations.entries) {
    if (t.field === 'model') assert.deepEqual(paths(t.id), ['/model']);
    else if (paths(t.owner).length) check(t.id, t.owner, ['name']);
    else assert.deepEqual(paths(t.id), []);
  }
}

// Check the emitted links against the actual readback, including targets in
// private steps. One deliberately dangling reference is separately declared.
export function checkMap(snapshot: ExchangeSample, objects: Mapping[], customer?: Customer) {
  const value = (path: string) => {
    const [member, at] = path.split('#');
    const key = member === 'assets/references.json' ? 'assets' : member!.replace(/\.json$/, '');
    return pointer(snapshot[key as keyof ExchangeSample], at!);
  };
  const known = new Set(objects.map(o => o.id));
  const pending = snapshot.sources.pending;
  assert.equal(objects.length, known.size);
  checkDestinations(snapshot, objects);
  // Identical player bytes cannot prove the source data survived. Compare
  // these authored values on all three ZIPs, even when projection is blocked.
  const fields = snapshot.sources.records.filter(r => r.field);
  const overrides = new Map(fields.map(r => [r.owner + r.field, [r.reference, r.checkedValue, r.state]]));
  assert.ok(fields.every(r => r.overridden) && fields.length === overrides.size, 'Field overrides');
  const expectedFields = new Map<string, (string | number)[]>([
    ['policy-centre/outside/close/ms', [5000, 4100, 'verified']],
    ['text-commute/override/en', ['LOCKED-TEMPLATE', 'Two stops, one driver light', 'verified']],
    ['text-commute/override/zh', ['基础短语', '两项请求共用司机灯', 'verified']],
  ]);
  if (pending.length) {
    assert.equal(pending[0]!.expected, 'Switch');
    expectedFields.set('policy-centre/outside/requires/0/id', ['release-key', 'former-enable', 'pending']);
  }
  assert.deepEqual(overrides, expectedFields, 'Missing or changed source override');
  assert.deepEqual([...known].sort(), snapshot.sources.records.filter(s => !s.field).map(s => s.owner).sort());
  // Audit the fixed ORBIT inputs independently of the projector's field
  // allowlist. Only two asset type tags also spell an object ID.
  const owners = new Map(objects.map(o => [o.path, o.id]));
  const expected = new Map<string, { owner: string; target: string }>();
  const census = (value: unknown, at: string, parent?: string) => {
    if (value !== null && typeof value === 'object') {
      for (const [key, item] of Object.entries(value)) {
        // A child ID also represents containment by its parent. Top-level
        // IDs without an enclosing object only declare identity.
        if (key === 'id' && owners.has(at) && !parent) continue;
        census(item, at + '/' + key, key === 'id' ? parent : owners.get(at) ?? parent);
      }
    } else if (typeof value === 'string' &&
      !/^assets\/references\.json#\/references\/\d+\/type$/.test(at) &&
      (known.has(value) || pending.some(issue => issue.target === value))) {
      assert.ok(parent, at);
      expected.set(at, { owner: parent, target: value });
    }
  };
  for (const [key, part] of Object.entries(snapshot)) if (key !== 'sources')
    census(part, (key === 'assets' ? 'assets/references' : key) + '.json#');
  assert.equal(objects.reduce((n, o) => n + o.references.length, 0), expected.size);
  assert.deepEqual(new Map(objects.flatMap(o =>
    o.references.map(r => [r.at, { owner: o.id, target: r.target }] as const))), expected);
  assert.deepEqual(snapshot.verification.cases.map(c => [c.id, c.rule, c.branch]), [
    ['case-tail-hit', 'tail-permission', 'hit'], ['case-tail-miss', 'tail-permission', 'miss'],
  ]);
  assert.equal(snapshot.scenarios.selected.length, 4);
  assert.equal(snapshot.scenarios.flows.length, 5);
  assert.equal(snapshot.translations.entries.length, 93);
  assert.equal(known.size, 277);
  assert.equal(expected.size, 423);
  for (const o of objects) {
    assert.equal(value(o.path + '/id'), o.id);
    assert.equal(value(o.source + '/owner'), o.id);
    assert.equal(value(o.source + '/current'), o.path);
    if (!o.customer.length) assert.ok(o.excluded);
    if (customer) for (const address of o.customer) {
      const result = pointer(customer, address);
      if (o.kind === 'Text') assert.deepEqual(result, value(o.path + '/reviewed'));
      if (['Section', 'Door', 'Button', 'Switch', 'Channel', 'RequestGroup', 'FeedbackBinding', 'Rule',
        'Scene', 'Flow', 'Step', 'Expectation'].includes(o.kind)) assert.equal(pointer(result, '/id'), o.id);
      if (o.kind === 'PowerPolicy') assert.deepEqual(result, value(o.path + '/value'));
      if (o.kind === 'InputBinding') assert.equal(result, value(o.path + '/group'));
    }
    for (const ref of o.references) {
      assert.equal(value(ref.at), ref.target);
      assert.ok(known.has(ref.target) || pending.some(issue => issue.owner === o.id && issue.target === ref.target &&
        o.path + issue.field === ref.at), 'Undeclared reference at ' + ref.at);
    }
  }
  const referenced = (id: string) => byId(objects, id).references.map(r => r.target);
  assert.ok(referenced('policy-centre').includes(pending.length ? 'former-enable' : 'release-key'));
  assert.ok(referenced('mount-centre-pad').includes('centre-leaf-2'));
  assert.ok(referenced('input-tail-pad').includes('tail-pad-call'));
  for (const branch of ['hit', 'miss']) assert.ok(referenced('case-tail-' + branch).includes('tail-permission'));
  return { objects: objects.length, edges: objects.reduce((n, o) => n + o.references.length, 0),
    sources: snapshot.sources.records.length, textPairs: snapshot.translations.entries.length,
    mapped: objects.filter(o => o.customer.length > 0).length, excluded: objects.filter(o => o.excluded).length };
}

function trial(order: Customer, p: ExchangeSample) {
  return p.verification.cases.map(c => {
    // Inject a private sequence into an isolated execution. Equipment, rule
    // graph and initial settings for the operation are never read from the editor.
    const run = new DemoRun({ ...order, flows: [c.sequence] }, c.sequence.id, 'batch');
    run.advance(10000);
    const actual = run.engine.events.filter(e => e.kind === 'rule' && e.subject === c.rule);
    assert.equal(actual.length, 1);
    assert.equal(actual[0]!.value, c.branch);
    assert.equal(run.summary.pass, c.sequence.steps.length);
    assert.equal(run.engine.events.filter(e => e.kind === 'opening' && e.subject === 'tail').length,
      c.branch === 'hit' ? 1 : 0);
    return { id: c.id, branch: c.branch, rule: c.rule, evidence: actual[0]!.id,
      input: c.sequence, rows: run.rows, trace: run.engine.trace() };
  });
}

function checklist(objects: Mapping[]) {
  return ['# ORBIT-417 逐对象核对', '',
    '工程侧按成员名与 JSON Pointer 定位。客户列指向解码后的订单。每项引用的完整字段位置见同名 JSON。', '',
    '| ID | 类型 | 后续任务 | 工程 | 来源 | 引用对象 | 客户字段或排除原因 |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...objects.map(o => '| ' + [o.id, o.kind, o.task, o.path, o.source,
      [...new Set(o.references.map(e => e.target))].join(', ') || '—', o.excluded ?? o.customer.join(', ')]
      .join(' | ') + ' |'), ''].join('\n');
}

export async function checkEntry(root: string) {
  function save(name: string, data: Buffer | string) {
    const target = join(root, name);
    mkdirSync(join(target, '..'), { recursive: true });
    writeFileSync(target, data, { flag: 'wx' });
    const bytes = readFileSync(target);
    assert.ok(bytes.equals(Buffer.from(data)));
    return bytes;
  }
  const json = (name: string, data: unknown) => save(name, JSON.stringify(data, null, 2) + '\n');
  const template = readFileSync(join(path, 'template.html'), 'utf8');
  const players = [
    ['index', customerOrder()], ['solo-2', customerOrder('solo-2')], ['solo-3', customerOrder('solo-3')],
    ['artic-3', customerOrder('artic-3')], ['orbit', independentOrder()],
  ] as const;
  const html = players.map(([name, raw]) => {
    const order = parseCustomer(raw);
    const bytes = readFileSync(join(path, name + '.html'));
    assert.ok(bytes.equals(Buffer.from(assembleCustomer(template, order))), 'Stale output · rebuild ' + name);
    const standalone = save('player/' + order.id + '.html', bytes).toString();
    const meta = standalone.match(/<meta name="cv-order" content="([^"]+)"/);
    assert.deepEqual(parseCustomerPayload(meta?.[1] ?? null), order);
    return { id: order.id, layout: order.layout, player: order.player, scenes: order.scenes.length,
      flows: order.flows.length, bytes: bytes.length, sha256: digest(bytes) };
  });
  const checks = [];
  for (const variant of variants) {
    const p = makeSample(variant);
    const file = variant === 'complete' ? 'ORBIT-417' : 'ORBIT-417-' + variant;
    const bytes = save('project/' + file + '.cvproj', await packageSample(p));
    const read = await verifySampleBytes(bytes, p);
    const result = inspectSample(read.snapshot, sampleResources());
    assert.equal(result.state, variant === 'complete' ? 'ready' : variant);
    const coverage = checkMap(read.snapshot, result.objects, result.state === 'ready' ? result.customer : undefined);
    const map = { snapshot: p.manifest.snapshot, view: 'customer paths describe the complete sample only',
      state: result.state, gaps: result.gaps, coverage, objects: result.objects, fields: p.sources.records.filter(s => s.field) };
    json('checks/' + file + '.objects.json', map);
    if (result.state === 'ready') {
      const order = result.customer;
      assert.deepEqual(order, parseCustomer(independentOrder()));
      const payload = JSON.stringify(order);
      const standalone = assembleCustomer(template, order);
      const candidate = byId(html, order.id).sha256;
      assert.equal(digest(standalone), candidate);
      for (const privateText of ['INSIDE-ORBIT', 'MATERIAL-417', 'case-tail', 'private-trip', 'internal-only',
        'LOCKED-TEMPLATE', 'reference-order', '工程师专用', '草稿专用', '工程用例', 'orbit-project']) {
        assert.ok(!payload.includes(privateText) && !standalone.includes(privateText) &&
          !standalone.includes(encodeURIComponent(privateText)), 'Unexpected engineering field');
      }
      save('checks/ORBIT-417.objects.md', checklist(result.objects));
      json('contract/ORBIT-417.customer.json', order);
      json('checks/engineering-cases.json', {
        candidate, casebook: digest(JSON.stringify(p.verification)), version: p.verification.version,
        runs: trial(order, p),
      });
      const flows = order.flows.map(flow => {
        const baseline = replay(order, flow.id, 'next');
        for (const mode of ['realtime', 'accelerated', 'step', 'fast', 'batch'] as const)
          assert.deepEqual(replay(order, flow.id, mode), baseline);
        assert.equal(baseline.rows.filter(row => row.result === 'pass').length, flow.steps.length);
        return { id: flow.id, ...baseline };
      });
      json('checks/customer-flows.json', { candidate, flows });
    } else {
      assert.throws(() => projectSample(p, sampleResources()), variant === 'pending' ? /former-enable/ : /split-service-v2/);
      assert.equal(digest(bytes), read.sha256);
    }
    checks.push({ file: file + '.cvproj', state: result.state, projectionPerformed: result.state === 'ready', gaps: result.gaps, coverage, manifest: read.manifest,
      bytes: read.bytes, sha256: read.sha256 });
  }
  const report = { checkpoint: 'M4-00', scope: 'M3 data handoff only', format: 3, customer: 'cv-customer/1',
    template: digest(template), files: html, checks, projectionEqualsIndependentOrder: true, sameHtmlBytes: true,
    branchCases: ['hit', 'miss'], deliveryRevision: null, editorExchangeTested: false, ownerTrialRecordedHere: false };
  json('checks/M4-00.json', report);
  return report;
}
