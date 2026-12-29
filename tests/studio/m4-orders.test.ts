import { describe, expect, it } from 'vitest';
import { Simulation } from '@cv/core';
import {
  archiveReceipt, changeSource, compareOrders, comparisonRank, orderIdentity, snapshotDigest, confirmSources, continueRevision, createOrder, encodeEngineering,
  initialChange, inspectBatch, installation, listOrders, openEngineering, orderNumber, previewOrder, referenceOrder,
  saveRevision, setInstallation, summarizeOrder, type StudioProject,
} from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';
import { OrderDraft } from '../../apps/studio/src/orders/draft';
import { inventory } from '../../packages/project/src/exchange-map';

const resources = sampleResources();
const blank = (number = 'DEMO-ARCH-001') => createOrder({ number, layout: 'solo-3', language: 'zh' }, resources);
const instant = '2026-12-28T00:23:05.000Z';
async function read(b: Uint8Array) {
  const doc = await openEngineering(b, resources);
  if (doc.status === 'protected') throw Error(doc.issues.join());
  return doc.project;
}
async function orbit(pending = false) {
  return read(await packageSample(makeSample(pending ? 'pending' : 'complete')));
}
const roundTrip = async (p: StudioProject) => read(await encodeEngineering(p, resources));

describe('typed order creation and M3 trial', () => {
  for (const layout of ['solo-2', 'solo-3', 'artic-3', 'artic-4'] as const) it(layout, async () => {
    const p = createOrder({ number: '2026 / 合成', layout, language: 'en' }, resources);
    expect(orderNumber(p)).toBe('2026 / 合成');
    expect(p.manifest.parent).toBeNull();
    expect(p.scenarios.flows).toHaveLength(0);
    expect(p.vehicle.doors).toHaveLength(Number(layout.at(-1)));
    expect(p.vehicle.body.sections).toHaveLength(layout.startsWith('artic') ? 2 : 1);
    const initial = { power: false, open: ['D1'], on: ['enable', 'stroller'], obstructed: ['D2'] };
    const edited = initialChange(p, initial);
    const run = new Simulation(previewOrder(edited));
    expect(run.power).toBe(false);
    expect(run.position('D1')).toBe(1);
    run.advance(0, [{ kind: 'power', on: true }]);
    expect(run.power).toBe(true);
    const saved = await roundTrip(saveRevision(edited, 'first', instant));
    expect(saved.order.initial).toEqual(initial);
    expect(saved.manifest.workingSave).toBe(1);
    expect(saved.order.language).toBe('en');
    expect(p.order.initial.on).toEqual([]);
  });
  it('rejects empty order numbers, absent sensors, duplicate ids and a missing switch', () => {
    expect(() => blank('  ')).toThrow();
    for (const options of [{ obstructed: ['D1'] }, { open: ['D1', 'D1'] }, { on: ['phantom'] }]) {
      const p = blank();
      expect(() => initialChange(p, { ...p.order.initial, ...options })).toThrow();
    }
    expect(orderNumber(blank('D1'))).toBe('D1');
    expect(blank('D1').order.id).not.toBe('D1');
  });
});

it('TEST-015 changes exactly the enable input and bookkeeping across independent reads, even with a pending edge', async () => {
  for (const pending of [false, true]) {
    const p = await orbit(pending);
    const expected = structuredClone(p);
    expected.order.initial.on.push('release-key');
    const edited = initialChange(p, expected.order.initial);
    const q = await roundTrip(saveRevision(edited, 'west-save', instant));
    expect(q.order).toEqual(expected.order);
    for (const part of ['vehicle','devices','rules','scenarios','verification','translations','assets','sources'] as const)
      expect(q[part]).toEqual(expected[part]);
    expect(q.manifest).toEqual({ ...p.manifest, snapshot: 'west-save', workingSave: 10 });
    expect(q.studio.history).toEqual([p.manifest.snapshot]);
    if (pending) {
      expect(q.sources.pending[0]?.target).toBe('former-enable');
      expect(() => previewOrder(q)).toThrow(/former-enable/);
    } else {
      expect(new Simulation(previewOrder(q)).switches).toContain('release-key');
    }
  }
});

it('rebuilds file and archive search by all six dimensions, with date bounds and strict receipts', () => {
  const p = blank();
  const r = summarizeOrder(p, instant);
  const archive = archiveReceipt(JSON.stringify({ schema: 'synthetic-archive/1', order: r }));
  expect(archive).toEqual(r);
  expect(() => archiveReceipt(JSON.stringify({ schema: 'synthetic-archive/1', order: { ...r, href: 'https://example.org/' } }))).toThrow();
  const q = summarizeOrder(createOrder({ number: 'SECOND', layout: 'artic-4', language: 'en' }, resources), instant);
  const filter = { number: 'demo', model: '星辰', doors: 3, device: '轮椅', feature: 'S13', after: '2026-12-27', before: '2026-12-29' };
  expect(listOrders([archive, q], filter)).toEqual([r]);
  for (const change of [{ model: 'missing' }, { number: '002' }, { doors: 4 }, { device: 'fake' },
    { feature: 'S12' }, { after: '2026-12-29' }, { before: '2026-12-26' }]) {
    expect(listOrders([r], { ...filter, ...change })).toEqual([]);
  }
});

it('separates shared baselines, tampered snapshot ids, forks and identical business identifiers', async () => {
  const p = await orbit();
  const a = saveRevision(initialChange(p, { ...p.order.initial, power: false }), 'west', instant);
  const b = saveRevision(p, 'east', instant);
  expect(compareOrders(p, structuredClone(p)).relation).toBe('same');
  expect(compareOrders(p, a).relation).toBe('descendant');
  expect(compareOrders(b, p).relation).toBe('ancestor');
  expect(compareOrders(a, b)).toMatchObject({ relation: 'fork', differences: expect.arrayContaining([
    expect.objectContaining({ path: 'order.json#/initial/power', before: false, after: true }),
  ]) });
  expect(compareOrders(p, initialChange(p, a.order.initial)).relation).toBe('conflict');
  expect(compareOrders(p, blank(p.order.id)).relation).toBe('namesake');
  const c = structuredClone(b);
  c.studio.history = [];
  c.manifest.parent = null;
  expect(compareOrders(a, c).relation).toBe('unknown');
  await expect(openEngineering(await encodeEngineering(a, resources), resources.slice(1))).resolves.toMatchObject({ status: 'protected' });
});

it('indexes only decoded content across migration, field order and ZIP encoding, including changed members', async () => {
  const legacy = await orbit();
  const copy = await roundTrip(legacy);
  const reordered = structuredClone(copy);
  reordered.order = Object.fromEntries(Object.entries(copy.order).reverse()) as typeof copy.order;
  const variant = await roundTrip(reordered);
  const content = await snapshotDigest(legacy);
  for (const p of [copy, variant]) {
    expect(compareOrders(p, legacy).relation).toBe('same');
    expect(await snapshotDigest(p)).toBe(content);
  }
  const altered = initialChange(copy, { ...copy.order.initial, power: !copy.order.initial.power });
  expect(compareOrders(legacy, altered).relation).toBe('conflict');
  expect(await snapshotDigest(altered)).not.toBe(content);
});

it('ranks snapshot conflicts and siblings ahead of the common ancestor, independent of file order', () => {
  const base = blank();
  const a = saveRevision(base,'west',instant);
  const b = saveRevision(base,'east',instant);
  const ref = referenceOrder(b,'OTHER-NUMBER');
  const random = blank('NOT-THIS');
  const peer = (p: StudioProject, filename = 'file', digest = 'other') =>
    comparisonRank(orderIdentity(p),orderIdentity(b),filename === 'EAST',digest === 'identical');
  expect(peer(b)).toBeLessThan(peer(a)!);
  expect(peer(a)).toBeLessThan(peer(base)!);
  expect(peer(b,'EAST','identical')).toBeGreaterThan(peer(a)!);
  expect(peer(ref)).not.toBeNull();
  expect(peer(blank(base.order.id))).not.toBeNull();
  expect(peer(random)).toBeNull();
  expect(peer(random,'EAST')).not.toBeNull();
  const old = structuredClone(a);
  old.studio.history = [];
  expect(peer(old)).not.toBeNull();
  expect(peer(old)).toBeLessThan(peer(base)!);
});

it('clones the selected subgraph with explicit ID remapping and preserved expectations, labels and ancestor', async () => {
  const p = await orbit();
  const pristine = structuredClone(p);
  const ref = referenceOrder(p, 'COPY-7');
  const all = ref.studio.mapping!;
  const mapped = (source: string) => all.find(m => m.from === source)!.to;
  expect(ref.scenarios.flows).toHaveLength(p.scenarios.flows.length);
  expect(ref.scenarios.selected).toEqual([]);
  expect(ref.manifest.parent).toEqual({ project: p.manifest.id, snapshot: p.manifest.snapshot, revision: 2 });
  expect(ref.manifest.id).not.toBe(p.manifest.id);
  for (const item of inventory(p)) {
    if (['Section','Asset','Vehicle','Scene'].includes(item.kind)) expect(mapped(item.id)).toBe(item.id);
    else expect(mapped(item.id)).not.toBe(item.id);
  }
  const demo = ref.verification.cases[0]!;
  expect(demo.rule).toBe(mapped('tail-permission'));
  expect(demo.sequence.steps[0]!.command).toEqual({ kind: 'press', id: mapped('tail-pad') });
  expect(demo.sequence.steps[0]!.checks[0]!.expect).toMatchObject({ target: { id: mapped('tail') }, count: 1 });
  expect(ref.translations.entries.find(t => t.owner === mapped('commute'))?.override?.zh).toBeTruthy();
  expect(ref.sources.records.some(r => r.origin === 'reference' && r.state === 'pending')).toBe(true);
  expect(() => previewOrder(ref)).toThrow();
  const selected = referenceOrder(p, 'COPY-8', ['commute']);
  expect(selected.scenarios.flows).toHaveLength(1);
  expect(selected.studio.mapping!.some(m => m.from === 'private-lamp')).toBe(false);
  expect(JSON.stringify(selected)).not.toContain('草稿专用');
  const ids = inspectBatch(selected).filter(x => !x.reason).map(x => x.id);
  const checked = confirmSources(selected, ids, '合成技术表 2.3');
  expect(previewOrder(await roundTrip(checked)).flows).toHaveLength(0);
  expect(p).toEqual(pristine);
  const next = continueRevision(p);
  expect(next.manifest).toMatchObject({ id: p.manifest.id, revision: 3, parent: ref.manifest.parent, deliveryRevision: null });
  expect(next.manifest.snapshot).not.toEqual(p.manifest.snapshot);
  expect(next.studio.history).toContain(p.manifest.snapshot);
});

it('keeps unbound external references, excludes them from approval and requires evidence again on source change', async () => {
  const p = referenceOrder(await orbit(true), 'NEW');
  const unresolved = p.sources.pending[0]!;
  expect(unresolved.target).toBe('former-enable');
  const rows = inspectBatch(p);
  expect(rows.some(x => x.owner === unresolved.owner && x.reason)).toBe(true);
  const invalid = rows.find(x => !!x.reason)!;
  expect(() => confirmSources(p, [invalid.id], '有依据')).toThrow();
  const valid = rows.find(x => !x.reason)!;
  expect(() => confirmSources(p, [valid.id], ' ')).toThrow();
  const a = confirmSources(p, [valid.id], '已查阅合成资料');
  const b = changeSource(a, valid.id, { origin: 'specification', locator: '技术表 A', version: '2' });
  const row = b.sources.records.find(s => s.id === valid.id)!;
  expect(row).toMatchObject({ state: 'pending', origin: 'specification', locator: '技术表 A', version: '2' });
  expect((await roundTrip(b)).sources.pending).toEqual(p.sources.pending);
});

it('keeps absence, unknown installation, present-off and unknown statistical quantity distinct', async () => {
  const p = blank();
  expect(installation(p, 'enable')).toBe('off');
  expect(installation(initialChange(p, { ...p.order.initial, on: ['enable'] }), 'enable')).toBe('on');
  const q = setInstallation(p, 'enable', 'unknown');
  expect(installation(q, 'enable')).toBe('unknown');
  expect(() => previewOrder(q)).toThrow();
  const r = setInstallation(q, 'enable', 'absent');
  expect(installation(await roundTrip(r), 'enable')).toBe('absent');
  expect(() => initialChange(r, { ...p.order.initial, on: ['enable'] })).toThrow();
  const s = setInstallation(p, 'stop', 'present', null);
  expect(s.devices.buttons[0]!.quantity).toBeNull();
  expect(previewOrder(s).buttons[0]!.quantity).toBeNull();
  expect(() => setInstallation(p, 'stop', 'present', 0)).toThrow();
});

it('undo and redo restore stable IDs and all reviews as one transaction, without rewinding disk history', async () => {
  const p = referenceOrder(await orbit(), 'COPY-9');
  const d = new OrderDraft(p, null, true);
  const confirmed = confirmSources(p, inspectBatch(p).map(x => x.id), '合成技术表');
  d.edit(confirmed);
  const savedIds = inventory(d.project).map(x => x.id);
  await d.save(async () => ({ name: 'saved.cvproj', digest: 'baseline' }));
  d.undo();
  expect(d.dirty).toBe(true);
  expect(d.project.sources).toEqual(p.sources);
  expect(d.project.manifest.workingSave).toBe(1);
  d.redo();
  expect(d.dirty).toBe(false);
  expect(d.project.sources).toEqual(confirmed.sources);
  expect(inventory(d.project).map(x => x.id)).toEqual(savedIds);
  d.undo();
  d.edit(continueRevision(p));
  expect(d.canRedo).toBe(false);
  expect(d.dirty).toBe(true);
});

it('does not lose field provenance when the last initial switch is disabled or a reviewed counter changes', async () => {
  const p = await orbit();
  p.order.initial.on.push('release-key');
  const reviewed = p.sources.records[0]!;
  p.sources.records.push({ ...reviewed, id: 'review-enable', owner: p.order.id, field: '/initial/on/0',
    current: 'order.json#/initial/on/0', checkedValue: 'release-key' },
  { ...reviewed, id: 'review-counter', owner: p.manifest.id, field: '/workingSave',
    current: 'manifest.json#/workingSave', checkedValue: 9 });
  const from = await roundTrip(p);
  const off = initialChange(from, { ...from.order.initial, on: [] });
  const next = await roundTrip(saveRevision(off, 'west', instant));
  expect(next.order.initial.on).toEqual([]);
  expect(next.studio.previousFields).toContainEqual(expect.objectContaining({ id: 'review-enable', checkedValue: 'release-key' }));
  expect(next.sources.records.find(r => r.id === 'review-counter')).toMatchObject({
    reference: 9, checkedValue: 10, overridden: true, state: 'verified',
  });
  expect(from.order.initial.on).toEqual(['release-key']);
});

it('preserves the checked quantity and scope when installation is changed with the same reference', async () => {
  const p = blank();
  const modified = setInstallation(p, 'stop', 'present', 4);
  const record = modified.sources.records.find(r => r.owner === 'stop' && r.field === '/quantity');
  expect(record).toMatchObject({ reference: 12, checkedValue: 4, overridden: true });
  const unavailable = setInstallation(modified, 'stop', 'unknown');
  expect(() => confirmSources(unavailable, [record!.id], 'unverified')).toThrow();
  const recovered = await roundTrip(setInstallation(unavailable, 'stop', 'present', 12));
  expect(recovered.sources.records.find(r => r.id === record!.id)).toMatchObject({ reference: 12, checkedValue: 12, overridden: false });
  expect(() => previewOrder(setInstallation(p, 'stop', 'absent'))).toThrow(/未装/);
});

it('distinguishes divergent copies of a reference from unrelated files and retains mapping across a new revision', async () => {
  const p = await orbit();
  const q = referenceOrder(p, 'NEXT');
  const next = await roundTrip(continueRevision(q));
  expect(next.studio.mapping).toEqual(q.studio.mapping);
  expect(next.studio.reference).toEqual(q.studio.reference);
  expect(compareOrders(p, next).relation).toBe('reference');
  expect(compareOrders(q, next).relation).toBe('descendant');
  const broken = structuredClone(next);
  broken.studio.mapping!.push(broken.studio.mapping![0]!);
  await expect(roundTrip(broken)).rejects.toThrow(/mapping/);
});

it('only a confirmed compatible target can repair an unresolved reference, with a recorded review', async () => {
  const { reconnect, replacements } = await import('@cv/project');
  const p = await orbit(true);
  const gap = p.sources.pending[0]!;
  expect(replacements(p, gap).map(r => r.id)).toEqual(['release-key','buggy-hold']);
  expect(() => reconnect(p, gap, 'entry')).toThrow();
  const q = reconnect(p, gap, 'release-key');
  expect(q.sources.pending).toEqual([]);
  expect(q.sources.records.find(r => r.id === 'source-missing-switch')).toMatchObject({
    reference: 'release-key', checkedValue: 'release-key', state: 'pending', overridden: false,
  });
  expect(() => reconnect(q, gap, 'buggy-hold')).toThrow();
  const reviewed = confirmSources(q, inspectBatch(q).map(row => row.id), '合成核对表 · 开关');
  expect(previewOrder(await roundTrip(reviewed)).doors[1]!.outside.requires[0]!.id).toBe('release-key');
  expect(p.sources.pending[0]).toEqual(gap);
});

it('rebases reviewed counter fields on save completion and undo across an outstanding write', async () => {
  const p = await orbit();
  p.sources.records.push({ ...p.sources.records[0]!, id: 'source-counter', owner: p.manifest.id,
    field: '/workingSave', current: 'manifest.json#/workingSave', checkedValue: 9 });
  const d = new OrderDraft(p, null);
  d.edit(initialChange(p, { ...p.order.initial, on: ['release-key'] }));
  const save = d.save(async () => ({ name: 'edited.cvproj', digest: 'digest' }));
  d.edit(initialChange(d.project, { ...d.project.order.initial, power: false }));
  await save;
  expect(d.dirty).toBe(true);
  expect((await roundTrip(d.project)).manifest.workingSave).toBe(10);
  d.undo();
  expect(d.dirty).toBe(false);
  expect((await roundTrip(d.project)).sources).toEqual(d.baseline.sources);
});

it('retires a cleared selection review without losing the historical basis for all-flow or partial reuse', async () => {
  const p = await orbit();
  const field = { ...p.sources.records[0]!, id: 'selection-field', owner:p.scenarios.id, field:'/selected/0',
    current:'scenarios.json#/selected/0', checkedValue:p.scenarios.selected[0]!, reference:'previous-flow',
    overridden:true, note:'independent choice A' };
  p.sources.records.push(field);
  p.sources.overrides.push(field.id);
  const before = await roundTrip(p);
  for (const flows of [undefined, [p.scenarios.flows[1]!.id], []]) {
    const copy = await roundTrip(referenceOrder(before,'FOLLOW-UP',flows));
    expect(copy.scenarios.selected).toEqual([]);
    expect(copy.studio.previousFields).toContainEqual(field);
    expect(copy.sources.records.some(r=>r.field.startsWith('/selected/'))).toBe(false);
    expect(copy.sources.overrides).not.toContain(field.id);
    expect(copy.scenarios.flows.length).toBe(flows?.length ?? p.scenarios.flows.length);
  }
  expect(before).toEqual(p);
});

it('excludes foreign leaves from a mount repair even when both doors have the same number of leaves', async () => {
  const { reconnect, replacements } = await import('@cv/project');
  const p = await orbit();
  const mount = p.vehicle.mounts.find(m => m.id === 'mount-centre-pad')!;
  const current = inventory(p).find(item => item.id === mount.id)!.path;
  mount.leaf = 'former-leaf';
  const gap = { owner:mount.id, field:'/leaf', target:mount.leaf, expected:'Leaf', reason:'panel removed' };
  p.sources.pending.push(gap);
  p.sources.records.push({ ...p.sources.records[0]!, id:'panel-review', owner:mount.id, field:gap.field, current:current + gap.field,
    checkedValue:gap.target, reference:null, overridden:false, state:'pending' });
  const open = await roundTrip(p);
  expect.soft(replacements(open,gap).map(c=>c.id)).toEqual(['centre-leaf-1','centre-leaf-2']);
  expect(() => reconnect(open,gap,'tail-leaf-1')).toThrow();
  const q = reconnect(open,gap,'centre-leaf-1');
  expect(q.sources.pending).toHaveLength(0);
  const checked = confirmSources(q,inspectBatch(q).map(r=>r.id),'independent installation check');
  expect(previewOrder(await roundTrip(checked)).buttons.find(b=>b.id==='centre-pad')!.leaf).toBe(1);
});
