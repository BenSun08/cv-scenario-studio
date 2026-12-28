import { describe, expect, it } from 'vitest';
import { byId, parseCustomer, type Customer } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import { inspectSample, projectSample, type ExchangeSample } from '../../packages/project/src/exchange';
import { independentOrder } from '../../tools/independent-order';
import { checkMap } from '../../tools/m3-entry-check';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample, verifySampleBytes } from '../../tools/m3-sample-archive';

const project = (p: ExchangeSample) => projectSample(p, sampleResources());
const privateOnly = ['INSIDE-ORBIT', 'MATERIAL-417', 'case-tail', 'private-trip', 'internal-only',
  'LOCKED-TEMPLATE', 'reference-order', '草稿专用', '工程师专用', '工程用例', 'approval'];
function noPrivateFields(order: Customer) {
  const json = JSON.stringify(order);
  for (const label of privateOnly) expect(json).not.toContain(label);
}

describe('M3-25b/c · known engineering sample and customer projection', () => {
  it('keeps editing identity, manual overrides, provenance, selection and cases separate from playback', () => {
    const p = makeSample();
    const initial = structuredClone(p);
    expect(p.manifest).toMatchObject({ format: 3, minimumReader: 3, workingSave: 9,
      revision: 2, deliveryRevision: null, parent: { revision: 1 }, engine: 'sim3.1', player: 'player3.1' });
    expect(p.scenarios.flows).toHaveLength(5);
    expect(p.scenarios.selected).toHaveLength(4);
    expect(p.verification.cases.map(c => c.branch)).toEqual(['hit', 'miss']);
    expect(p.devices.switches.find(s => s.id === 'release-key')?.kind).toBe('enable');
    expect(p.order.initial.on).toEqual([]);
    const result = project(p);
    expect(result).toEqual(parseCustomer(independentOrder()));
    noPrivateFields(result);
    expect(p).toEqual(initial);
    expect(p.sources.records.find(s => s.owner === 'policy-centre' && s.field === '/outside/close/ms'))
      .toMatchObject({ reference: 5000, overridden: true, state: 'verified' });
    expect(byId(result.doors, 'centre').outside.close!.ms).toBe(4100);
    expect(result.model).toEqual({ en: 'Orbit 18 · Airport shuttle', zh: '环线 18 米机场摆渡车' });
    expect(result.flows[0]!.name.en).toBe('Two stops, one driver light');
    expect(p.translations.entries.some(t => t.owner === 'commute' && t.override)).toBe(true);
    p.scenarios.selected = [];
    const free = project(p);
    expect(free).toEqual({ ...result, flows: [] });
    expect(JSON.stringify(free)).not.toContain('Two stops, one driver light');
  });

  it('locates every object, source and dependency in the exact engineering and customer partitions', () => {
    const p = makeSample();
    const { objects, state } = inspectSample(p, sampleResources());
    expect(state).toBe('ready');
    const keys = new Set(objects.map(o => o.id));
    expect(keys.size).toBe(objects.length);
    for (const row of objects) {
      expect(row.path).toMatch(/\.json#(\/|$)/);
      expect(row.source).toMatch(/^sources\.json#\/records\/\d+$/);
      for (const edge of row.references) {
        expect(keys.has(edge.target), row.id + ' → ' + edge.target).toBe(true);
        expect(edge.at).toMatch(/\.json#\//);
      }
      if (!row.customer.length) expect(row.excluded).toBeTruthy();
    }
    for (const id of ['release-key', 'centre', 'centre-leaf-2', 'mount-centre-pad', 'input-centre-pad',
      'blue-rail-call', 'blue-rail-cab', 'policy-centre', 'tail-permission', 'commute', 'open-centre',
      'case-tail-hit', 'case-tail-miss', 'text-commute', 'private-trip', 'sound-aisle-pad-call'])
      expect(keys.has(id), id).toBe(true);
    expect(byId(objects, 'tail-permission').references.map(r => r.target))
      .toEqual(expect.arrayContaining(['tail-pad', 'release-key', 'tail-pad-call']));
    expect(byId(objects, 'case-tail-miss').customer).toEqual([]);
    expect(byId(objects, 'private-trip').customer).toEqual([]);
    expect(byId(objects, 'policy-centre').customer).toContain('/doors/1/outside');
    expect(byId(objects, 'text-commute').customer).toEqual(['/flows/0/name']);
  });

  it('checks every mapped dependency against the sample even when a target exists elsewhere', () => {
    const p = makeSample();
    const { objects } = inspectSample(p, sampleResources());
    const customer = project(p);
    const shortened = structuredClone(objects);
    const policy = byId(shortened, 'policy-centre');
    policy.references = policy.references.filter(r => r.target !== 'release-key');
    expect(() => checkMap(p, shortened, customer)).toThrow();
    expect(() => checkMap(p, objects.filter(o => o.id !== 'text-commute'), customer)).toThrow();
    const wrong = structuredClone(objects);
    byId(wrong, 'case-tail-hit').source = byId(wrong, 'case-tail-miss').source;
    expect(() => checkMap(p, wrong, customer)).toThrow();
    const report = checkMap(p, objects, customer);
    expect(report).toMatchObject({ objects: 277, mapped: 248, excluded: 29, textPairs: 93, edges: 423 });
    expect(byId(objects, 'orbit-project').references).toContainEqual({
      at: 'manifest.json#/parent/project', target: 'orbit-project',
    });
  });

  it('rejects a real reference filed under a different engineering object', () => {
    const p = makeSample();
    const { objects } = inspectSample(p, sampleResources());
    const centre = byId(objects, 'policy-centre');
    const ref = centre.references.find(r => r.target === 'release-key')!;
    centre.references = centre.references.filter(r => r !== ref);
    byId(objects, 'policy-entry').references.push(ref);
    expect(() => checkMap(p, objects, project(p))).toThrow();
  });

  it.each([
    ['policy-centre', 'policy-entry'],
    ['beam-centre', 'beam-tail'],
    ['centre-leaf-2', 'joint-exit-leaf-2'],
    ['mount-centre-pad', 'mount-tail-pad'],
    ['sound-aisle-pad-call', 'sound-blue-rail-call'],
  ])('checks the owner of flattened customer fields for %s', (id, other) => {
    const p = makeSample();
    const { objects } = inspectSample(p, sampleResources());
    byId(objects, id).customer = byId(objects, other).customer;
    expect(() => checkMap(p, objects, project(p))).toThrow();
  });

  it('rejects an omitted policy field even in a non-projectable variant', () => {
    const p = makeSample('pending');
    const { objects } = inspectSample(p, sampleResources());
    byId(objects, 'policy-centre').customer.pop();
    expect(() => checkMap(p, objects)).toThrow();
  });

  it('does not certify the same customer data if the original delay override has disappeared', () => {
    const p = makeSample();
    p.sources.records = p.sources.records.filter(row => row.id !== 'source-centre-delay');
    p.sources.overrides = p.sources.overrides.filter(id => id !== 'source-centre-delay');
    expect(project(p)).toEqual(parseCustomer(independentOrder()));
    const { objects } = inspectSample(p, sampleResources());
    expect(() => checkMap(p, objects, project(p))).toThrow(/override/);
  });

  it('checks the source value and target kind even in the blocked exchange samples', () => {
    const future = makeSample('unsupported');
    byId(future.sources.records, 'source-centre-delay').reference = 4101;
    const blocked = inspectSample(future, sampleResources());
    expect(() => checkMap(future, blocked.objects)).toThrow(/override/);
    const pending = makeSample('pending');
    pending.sources.pending[0]!.expected = 'Door';
    const unresolved = inspectSample(pending, sampleResources());
    expect(() => checkMap(pending, unresolved.objects)).toThrow(/Switch/);
  });

  it('requires separate reviewed sources for both sides of a translation override', () => {
    const p = makeSample();
    p.sources.records = p.sources.records.filter(row => row.id !== 'source-commute-zh');
    p.sources.overrides = p.sources.overrides.filter(id => id !== 'source-commute-zh');
    expect(() => project(p)).toThrow(/text-commute/);
    const stale = makeSample();
    byId(stale.scenarios.flows, 'commute').name.en = 'Changed template';
    expect(() => project(stale)).toThrow(/text-commute/);
  });

  it('can exercise both authored branches using only the customer hardware and private test input', () => {
    const sample = makeSample();
    const runtime = project(sample);
    for (const c of sample.verification.cases) {
      const probe = new DemoRun({ ...runtime, flows: [c.sequence] }, c.sequence.id, 'batch');
      probe.advance(10000);
      expect(probe.summary.pass).toBe(c.sequence.steps.length);
      expect(probe.engine.events.filter(e => e.kind === 'rule').map(e => [e.subject, e.value]))
        .toEqual([['tail-permission', c.branch]]);
      expect(probe.engine.events.filter(e => e.kind === 'opening')).toHaveLength(c.branch === 'hit' ? 1 : 0);
    }
    sample.verification.cases[0]!.sequence.steps[0]!.checks[0]!.expect =
      { kind: 'count', target: { event: 'opening', id: 'tail' }, count: 0, within: 0, scope: 'caused' };
    expect(project(sample)).toEqual(runtime);
  });

  it('keeps missing targets and unknown required capabilities intact and blocks projection', () => {
    const unresolved = makeSample('pending');
    const future = makeSample('unsupported');
    const old = JSON.stringify([unresolved, future]);
    const pending = inspectSample(unresolved, sampleResources());
    expect(pending.state).toEqual('pending');
    expect(pending.gaps).toContain('rules.json#/policies/1/outside/requires/0/id → former-enable');
    expect(inspectSample(future, sampleResources())).toMatchObject({
      state: 'unsupported', gaps: ['split-service-v2'],
    });
    expect(() => project(unresolved)).toThrow(/former-enable/);
    expect(() => project(future)).toThrow(/split-service-v2/);
    expect(JSON.stringify([unresolved, future])).toBe(old);
    unresolved.sources.pending.length = 0;
    expect(() => inspectSample(unresolved, sampleResources())).toThrow(/former-enable/);
    const stale = makeSample('pending');
    stale.sources.pending[0]!.target = 'another-switch';
    expect(() => inspectSample(stale, sampleResources())).toThrow();
  });

  it('refuses unversioned, corrupted, misbound or unreviewed engineering data before projection', () => {
    const mutations: Array<(p: ExchangeSample) => void> = [
      p => { Object.assign(p.manifest, { format: 4 }); },
      p => { Object.assign(p.manifest, { engine: 'sim3.next' }); },
      p => { p.manifest.required.pop(); },
      p => { p.assets.references[0]!.sha256 = 'a'.repeat(64); },
      p => { p.assets.references.pop(); },
      p => { p.sources.records.pop(); },
      p => { p.sources.records[1]!.state = 'pending'; },
      p => { p.translations.entries[0]!.reviewed.en += '!'; },
      p => { p.translations.entries.pop(); },
      p => { p.translations.entries[0]!.reviewed.zh = ''; },
      p => { p.rules.inputs[0]!.group = 'missing-group'; },
      p => { p.rules.inputs[1]!.button = p.rules.inputs[0]!.button; },
      p => { p.verification.cases[0]!.rule = 'missing-rule'; },
      p => { p.verification.cases[0]!.sequence.steps[0]!.command = { kind: 'press', id: 'not-installed' }; },
      p => { p.scenarios.selected.push('commute'); },
      p => { p.vehicle.mounts.find(m => m.leaf)!.leaf = 'entry-leaf-1'; },
      p => { Object.assign(p.scenarios.flows[0]!.steps[0]!, { secret: 'INSIDE-ORBIT' }); },
      p => { p.rules.policies[1]!.outside.close!.ms = 4000; },
    ];
    for (const change of mutations) {
      const p = makeSample();
      change(p);
      expect(() => project(p), String(change)).toThrow();
    }
  });

  it('isolates each compatibility case without changing any unrelated engineering data', () => {
    const complete = makeSample();
    // Normalize only a detached comparison copy. Runtime inspection must
    // leave the actual unresolved target and capability untouched.
    const pending = structuredClone(makeSample('pending'));
    const unsupported = structuredClone(makeSample('unsupported'));
    expect(new Set([complete, pending, unsupported].map(p => p.manifest.snapshot)).size).toBe(3);
    unsupported.manifest.snapshot = complete.manifest.snapshot;
    expect(unsupported.manifest.required.pop()).toBe('split-service-v2');
    expect(unsupported).toEqual(complete);

    pending.manifest.snapshot = complete.manifest.snapshot;
    const condition = byId(pending.rules.policies, 'policy-centre').outside.requires[0]!;
    expect(condition.id).toBe('former-enable');
    expect(pending.sources.pending.pop()).toMatchObject({
      owner: 'policy-centre', field: '/outside/requires/0/id', target: condition.id, expected: 'Switch',
    });
    const record = pending.sources.records.pop()!;
    expect(record).toMatchObject({ reference: 'release-key', checkedValue: condition.id, state: 'pending' });
    expect(pending.sources.overrides.pop()).toBe(record.id);
    condition.id = 'release-key';
    expect(pending).toEqual(complete);
  });

  it('verifies the exact member list, versions, byte counts and digests for all three reproducible ZIPs', async () => {
    for (const variant of ['complete', 'pending', 'unsupported'] as const) {
      const data = makeSample(variant);
      const a = await packageSample(data);
      const b = await packageSample(data);
      expect(a.equals(b)).toBe(true);
      const report = await verifySampleBytes(a, data);
      expect(report.manifest.files.map(f => f.path)).toEqual(expect.arrayContaining([
        'order.json', 'vehicle.json', 'devices.json', 'rules.json', 'scenarios.json',
        'translations.json', 'assets/references.json', 'sources.json', 'verification.json',
      ]));
      expect(report.manifest.files.some(f => f.path === 'manifest.json')).toBe(false);
      expect(report.snapshot).toEqual(data);
      await expect(verifySampleBytes(a.subarray(0, a.length - 12), data)).rejects.toThrow();
      const changed = structuredClone(data);
      changed.manifest.workingSave++;
      await expect(verifySampleBytes(a, changed)).rejects.toThrow();
    }
  });
});
