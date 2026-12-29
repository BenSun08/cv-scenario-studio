import { describe, expect, it } from 'vitest';
import { buildBody, hardwarePoint, leafPose } from '@cv/visuals';
import { byId, validateBody } from '@cv/core';
import {
  bodyPreset, changeDoor, changeLayout, changeSource, configureBody, confirmSources, createOrder, encodeEngineering,
  impactOf, initialChange, inspectBatch, replacements, mapDoors, modelName, moveMount, openEngineering, previewOrder, reconnect,
  referenceOrder, saveRevision, setInstallation, restoreScene, type StudioProject,
} from '@cv/project';
import { makeSample } from '../../tools/m3-sample';
import { sampleResources, studioResources } from '../../tools/resource-catalog';
import { packageSample } from '../../tools/m3-sample-archive';
import { OrderDraft } from '../../apps/studio/src/orders/draft';

const resources = studioResources();
const read = async (bytes: Uint8Array) => {
  const doc = await openEngineering(bytes, resources);
  if (doc.status === 'protected') throw Error(doc.issues.join());
  return doc.project;
};
const orbit = async () => read(await packageSample(makeSample()));
const reopen = async (p: StudioProject) => read(await encodeEngineering(
  saveRevision(p, 'west-' + p.manifest.workingSave, '2026-12-28T02:00:00.000Z'), resources));
const three = () => createOrder({ number: 'DEMO-ARCH-001', layout: 'solo-3', language: 'zh' }, resources);
function attest(p: StudioProject) {
  const ids = inspectBatch(p).filter(r => !r.reason).map(r => r.id);
  return ids.length ? confirmSources(p, ids, '合成图纸 E · 位置与依附') : p;
}

describe('W1 parameterized geometry', () => {
  it('round trips section length, articulation, independent stations, axles and a reset to the actual preset', async () => {
    const p = await orbit();
    const body = structuredClone(p.vehicle.body);
    body.jointMm = 1250;
    body.sections[1]!.lengthMm = 7350;
    body.sections[1]!.stationsMm[0] = 1800;
    body.sections[0]!.axlesMm[0] = 2950;
    const q = await reopen(configureBody(p, body));
    expect(modelName(q)).toContain('18.4');
    const bus = buildBody(previewOrder(attest(q)));
    expect(bus.length).toBeCloseTo(18.4);
    expect(bus.openings[2]!.x).toBeCloseTo(12.85);
    expect(bus.sections[0].wheels[0]).toBe(2.95);
    const reset = configureBody(q, bodyPreset(q.vehicle.layout));
    expect(reset.vehicle.body.sections[1]!.stationsMm).toEqual([1850,6300]);
    expect(p.vehicle.body.sections[1]!.stationsMm).toEqual([1580,6100]);
  });
  for (const values of [[1140, 2100, 10650], [100, 6100, 10650], [1140, 6100, 11950], [1140,8650,10650],
    [1140,10650,6100], [1140,6100]]) it('refuses invalid door and axle geometry ' + values.join(','), () => {
    const p = three();
    const body = bodyPreset('solo-3');
    body.sections[0]!.stationsMm = values;
    expect(() => configureBody(p, body)).toThrow(/body|section|station|door/i);
  });
  it('rejects incorrect section and cannot move a leaf to a different parent', async () => {
    const p = await orbit();
    const body = structuredClone(p.vehicle.body);
    body.sections[0]!.id = 'rear';
    expect(() => configureBody(p, body)).toThrow(/body|section|station|door/i);
    expect(() => moveMount(p, 'mount-centre-pad', { door: 'tail', mount: 'leaf', leaf: 'centre-leaf-2', height: 1200, u: .5 })).toThrow();
    expect(() => moveMount(p, 'mount-centre-pad', { door: 'centre', mount: 'body', leaf: null, height: 1150, u: 1.01 })).toThrow();
    const bad = structuredClone(p);
    bad.vehicle.mounts[0]!.leaf = 'centre-leaf-1';
    await expect(reopen(bad)).rejects.toThrow();
  });
  it.each(['body', 'wall', 'pole'] as const)('keeps %s hardware clear of the adjacent openings at minimum spacing', mount => {
    const o = previewOrder(three());
    o.doors.forEach(d => { d.kind = 'swing-2'; });
    const section = o.body!.sections[0]!;
    section.stationsMm = [4600, 6100, 7600];
    section.axlesMm = [2850, 10200];
    validateBody(o);
    const bus = buildBody(o);
    for (const door of o.doors) {
      const points = [0, .5, 1].map(u => {
        const b = { ...o.buttons[0]!, door: door.id, mount, u, leaf: null };
        const point = hardwarePoint(bus, o, b, 0);
        expect(point).toEqual(hardwarePoint(bus, o, b, 1));
        for (const other of bus.openings) expect(Math.abs(point.x - other.x)).toBeGreaterThan(.61 + .111);
        return point.x;
      });
      expect(new Set(points).size).toBe(3);
    }
  });
  it('validates explicit direction and keeps vehicle-fixed attachments independent from the travel direction', async () => {
    const p = await orbit();
    expect(() => changeDoor(p, 'entry', 'slide-1', 'front', resources)).toThrow();
    expect(() => changeDoor(p, 'centre', 'slide-2', 'front', resources)).toThrow();
    const front = previewOrder(attest(changeDoor(p, 'tail', 'swing-1', 'front', resources)));
    const rear = previewOrder(attest(changeDoor(p, 'tail', 'swing-1', 'rear', resources)));
    const signed = (o: typeof front) => leafPose(buildBody(o), byId(o.doors, 'tail'), 1)[0]!.angle;
    expect(signed(front)).toBeCloseTo(Math.PI / 2);
    expect(signed(rear)).toBeCloseTo(-Math.PI / 2);
    const fixed = (o: typeof front) => hardwarePoint(buildBody(o), o, byId(o.buttons, 'tail-pad'), 1);
    expect(fixed(front)).toEqual(fixed(rear));
  });
});

it('double swing to single sliding keeps leaf one and the fixed points, preserves a dangling leaf and requires relocation', async () => {
  const p = await orbit();
  expect(byId(p.vehicle.mounts, 'mount-centre-pad').leaf).toBe('centre-leaf-2');
  const next = changeDoor(p, 'centre', 'slide-1', 'front', resources);
  expect(byId(next.vehicle.doors, 'centre').leaves).toEqual([{ id: 'centre-leaf-1' }]);
  expect(byId(next.vehicle.mounts, 'mount-centre-rail')).toEqual(byId(p.vehicle.mounts, 'mount-centre-rail'));
  const q = await reopen(next);
  const gap = q.sources.pending.find(t => t.target === 'centre-leaf-2')!;
  expect(gap).toMatchObject({ owner: 'mount-centre-pad', field: '/leaf', expected: 'Leaf' });
  expect(() => reconnect(q, gap, 'tail-leaf-1')).toThrow();
  expect(() => previewOrder(attest(q))).toThrow(/centre-leaf-2/);
  const fixed = moveMount(q, 'mount-centre-pad', { door: 'centre', mount: 'leaf', leaf: 'centre-leaf-1', height: 1350, u: .62 });
  expect(fixed.sources.pending).toEqual([]);
  const vehicle = previewOrder(attest(fixed));
  const body = buildBody(vehicle);
  const panel = byId(vehicle.buttons, 'centre-pad');
  const frame = byId(vehicle.buttons, 'centre-rail');
  expect(hardwarePoint(body, vehicle, panel, 1).x - hardwarePoint(body, vehicle, panel, 0).x).toBeCloseTo(-1.22);
  expect(hardwarePoint(body, vehicle, frame, 1)).toEqual(hardwarePoint(body, vehicle, frame, 0));
  expect((await reopen(fixed)).vehicle).toEqual(fixed.vehicle);
});

it('restores the original representatives only on request after a repair, then requires review of their flows', async () => {
  const p = await orbit();
  const mount = byId(p.vehicle.mounts, 'mount-centre-pad');
  const s = byId(p.scenarios.scenes, 'S06');
  const inside = await reopen(moveMount(p, mount.id, { ...mount, mount: 'wall', leaf: null }));
  expect(inside.studio.inactiveScenes).toContainEqual(s);
  expect(() => restoreScene(inside, 'S06')).toThrow(/代表/);
  const moved = await reopen(moveMount(inside, mount.id, mount));
  expect(moved.studio.inactiveScenes).toContainEqual(s);
  const reviewed = attest(moved);
  expect(() => previewOrder(reviewed)).toThrow(/场景已停用 S06/);
  expect(() => restoreScene(setInstallation(reviewed, 'centre-pad', 'unknown'), 'S06')).toThrow(/代表/);
  const broken = changeDoor(reviewed, 'centre', 'slide-1', 'auto');
  expect(() => restoreScene(broken, 'S06')).toThrow(/代表/);
  const fixed = await reopen(restoreScene(reviewed, 'S06'));
  expect(fixed.scenarios.scenes).toContainEqual(s);
  expect(fixed.studio.inactiveScenes).not.toContainEqual(s);
  expect(reviewed.studio.inactiveScenes).toContainEqual(s);
  expect(fixed.scenarios.flows).toEqual(p.scenarios.flows);
  expect(fixed.sources.records.filter(r => r.state === 'pending').map(r => r.owner))
    .toEqual(expect.arrayContaining(['S06', 'release', 'care']));
  expect(() => previewOrder(fixed)).toThrow(/待核实/);
  expect(previewOrder(attest(fixed)).scenes).toContainEqual(s);
  expect(() => restoreScene(fixed, 'S06')).toThrow();
});

it.each(['D2','D3'])('reviews the changed request and its text before relocating the external key to %s inside', async door => {
  const p = three();
  const affected = impactOf(p, ['mount-out2']);
  expect(affected).toContainEqual(expect.objectContaining({ id: 'open-out2', kind: 'RequestGroup', via: 'input-out2' }));
  const q = await reopen(moveMount(p, 'mount-out2', { door, mount: 'wall', leaf: null, height: 1570, u: .67 }));
  expect(byId(q.rules.groups, 'open-out2').operate).toEqual({ door, source: 'inside' });
  const text = q.translations.entries.find(row => row.owner === 'open-out2')!.id;
  const pending = q.sources.records.filter(r => !r.field && r.state === 'pending').map(r => r.owner);
  expect(pending).toEqual(expect.arrayContaining(['open-out2', text]));
  expect(pending).not.toContain('open-in2');
  expect(byId(p.rules.groups, 'open-out2').operate).toEqual({ door: 'D2', source: 'outside' });
});

it('can still inspect a binding while its request group is unresolved', () => {
  const p = three();
  byId(p.rules.inputs, 'input-out2').group = 'unknown-request';
  const uses = impactOf(p, ['mount-out2']).map(row => row.id);
  expect(uses).toContain('input-out2');
  expect(uses).not.toContain('unknown-request');
});

it('reopens indirect reviews through the device, scene, rule and independent case when a mount source changes', async () => {
  const p = await orbit();
  const row = p.sources.records.find(r => r.owner === 'mount-tail-pad' && !r.field)!;
  const q = await reopen(changeSource(p, row.id, { origin: 'specification', locator: '后门安装图', version: 'C' }));
  const pending = q.sources.records.filter(r => r.state === 'pending').map(r => r.owner);
  for (const owner of ['mount-tail-pad','tail-pad','tail-pad-call','S10','tail-permission','case-tail-hit','case-tail-miss','text-tail-pad'])
    expect(pending).toContain(owner);
  expect(pending).not.toContain('mount-centre-pad');
  expect(q.verification).toEqual(p.verification);
  expect(q.scenarios).toEqual(p.scenarios);
  expect(p.sources.records.every(r => r.state === 'verified')).toBe(true);
  expect(previewOrder(attest(q))).toEqual(previewOrder(p));
});

it('TEST-003 follows device, rule, door group, power, bilingual, step, expectation and private-case edges', async () => {
  const p = await orbit();
  const affected = impactOf(p, ['joint-exit','tail']);
  const kinds = [...new Set(affected.map(row => row.kind))];
  for (const expected of ['MountZone','Button','Scene','RequestGroup','Rule','DoorPolicy','PowerPolicy','Step',
    'Expectation','VerificationCase','Text','Flow','Obstruction']) expect(kinds).toContain(expected);
  expect(affected.map(row => row.id)).toEqual(expect.arrayContaining(['case-tail-hit', 'case-tail-miss',
    'S10','S11','S12','tail-permission','retain-waiting-joint-pad-call','text-tail-pad']));
  const before = structuredClone(p);
  const plan = mapDoors(p, 'solo-2');
  expect(plan.map(row => row.from)).toEqual(['entry','centre','joint-exit','tail']);
  expect(plan[0]!.suggested).toBe(0);
  expect(plan[1]!.suggested).not.toBe(1);
  const d = new OrderDraft(p, null);
  d.edit(changeLayout(p, 'solo-2', [{ from: 'entry', to: 0 }]));
  const q = await reopen(d.project);
  expect(q.vehicle.doors).toHaveLength(2);
  expect(q.vehicle.doors[0]!.id).toBe('entry');
  expect(q.vehicle.doors[1]!.id).not.toBe('centre');
  const newPolicy = q.rules.policies.find(r => r.door === q.vehicle.doors[1]!.id)!;
  expect(newPolicy.outside.close).toBeNull();
  expect(q.scenarios.scenes.some(s => ['S11','S12'].includes(s.id))).toBe(false);
  expect(q.studio.inactiveScenes!.map(s => s.id)).toEqual(expect.arrayContaining(['S11','S12']));
  expect(q.sources.pending.map(t => t.target)).toEqual(expect.arrayContaining(['centre','joint-exit','tail']));
  expect(q.verification).toEqual(before.verification);
  expect(q.scenarios.flows).toEqual(before.scenarios.flows);
  expect(() => previewOrder(q)).toThrow();
  expect(p).toEqual(before);
  d.undo();
  expect(d.project).toEqual(before);
  d.redo();
  expect(d.project.vehicle.doors).toEqual(q.vehicle.doors);
  expect(d.project.sources).toEqual(q.sources);
});

it('does not infer middle-to-rear continuity by number, and rejects duplicate mapping or unreviewed model changes', async () => {
  const p = three();
  const mapping = mapDoors(p, 'solo-2');
  expect(mapping[1]!.role).toBe('middle');
  expect(mapping[1]!.suggested).toBeNull();
  expect(mapping[2]!.suggested).toBe(1);
  expect(() => changeLayout(p, 'solo-2', [{ from: 'D1', to: 0 }, { from: 'D2', to: 0 }])).toThrow();
  const q = changeLayout(p, 'solo-2', [{ from: 'D1', to: 0 }, { from: 'D3', to: 1 }]);
  expect(q.vehicle.doors.map(d => d.id)).toEqual(['D1','D3']);
  expect(q.sources.pending.some(t => t.target === 'D2')).toBe(true);
  expect(q.studio.inactiveScenes!.map(s => s.id)).toEqual(expect.arrayContaining(['S07','S09']));
  const r = await reopen(referenceOrder(q, 'REF-OPEN'));
  expect(r.sources.pending.some(t => t.target === 'D2')).toBe(true);
  expect(r.studio.inactiveScenes!.map(s => s.id)).toEqual(q.studio.inactiveScenes!.map(s => s.id));
});

it('does not claim support for the newer direction assets on a legacy-only workspace', async () => {
  const source = await orbit();
  const legacy = sampleResources();
  expect(legacy.some(r => r.id.startsWith('extension-'))).toBe(false);
  const q = changeDoor(source, 'tail', 'swing-1', 'front', resources);
  const bytes = await encodeEngineering(q, resources);
  expect((await openEngineering(bytes, legacy))).toMatchObject({ status: 'protected',
    issues: expect.arrayContaining([expect.stringContaining('extension-panels-4')]) });
  expect((await openEngineering(await packageSample(makeSample()), legacy)).status).toBe('ready');
  expect((await openEngineering(await packageSample(makeSample()), resources)).status).toBe('ready');
  q.assets.references = legacy;
  await expect(encodeEngineering(q, resources)).rejects.toThrow(/sources.current/);
  q.sources.records = q.sources.records.filter(r => r.owner !== 'extension-panels-4');
  await expect(encodeEngineering(q, resources)).rejects.toThrow(/extension-panels-4/);
});

it('offers only compatible replacement locations and never duplicates live door policies or sensors', async () => {
  const p = await orbit();
  const changed = changeDoor(p, 'centre', 'slide-1', 'auto');
  const leaf = changed.sources.pending.find(g => g.target === 'centre-leaf-2')!;
  expect(replacements(changed, leaf).map(x => x.id)).toEqual(['centre-leaf-1']);
  const q = changeLayout(p, 'solo-2', [{ from: 'entry', to: 0 }, { from: 'centre', to: 1 }]);
  const policy = q.sources.pending.find(g => g.owner === p.rules.policies.find(r => r.door === 'tail')?.id)!;
  expect(replacements(q, policy)).toEqual([]);
  expect(() => reconnect(q, policy, 'centre')).toThrow();
  const oldSensor = p.devices.sensors.find(s => s.door === 'tail')!;
  expect(replacements(q, q.sources.pending.find(g => g.owner === oldSensor.id)!)).not.toContainEqual(
    expect.objectContaining({ id: 'centre' }));
  expect((await reopen(q)).sources.pending).toEqual(q.sources.pending);
});

it('marks rear-door dependents when changing only the articulation gap', async () => {
  const p = await orbit();
  const copy = configureBody(p, { ...p.vehicle.body, jointMm: p.vehicle.body.jointMm + 100 });
  expect(copy.sources.records.find(r => r.owner === 'tail-pad' && !r.field)?.state).toBe('pending');
  expect(copy.verification).toEqual(p.verification);
});

it('relinks a missing initial position together with the saved initial-change record', async () => {
  const p = three();
  const changed = initialChange(p, { ...p.order.initial, open: ['D2'] });
  const q = changeLayout(changed, 'solo-2', [{ from: 'D1', to: 0 }, { from: 'D3', to: 1 }]);
  const gap = q.sources.pending.find(g => g.owner === q.order.id && g.target === 'D2')!;
  const fixed = reconnect(await reopen(q), gap, 'D3');
  expect(fixed.order.initial.open).toEqual(['D3']);
  expect(fixed.studio.initialSource?.after.open).toEqual(['D3']);
  expect(fixed.sources.pending.length).toBe(q.sources.pending.length - 1);
});
