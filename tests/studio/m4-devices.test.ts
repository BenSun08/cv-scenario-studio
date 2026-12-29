import { expect, it } from 'vitest';
import { byId, parseCustomer, Simulation } from '@cv/core';
import {
  addDevice, availablePoint, availableScenes, changeLayout, configureScene, confirmSources, controlScope, createOrder,
  deviceCatalog, deviceRecord, encodeEngineering, impactOf, initialChange, inspectBatch, mountingPreset, moveMount,
  openEngineering, previewOrder, referenceOrder, removeDevice, reuseDevice, samePoint, saveRevision, setControlScope,
  type StudioProject,
} from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';
import { OrderDraft } from '../../apps/studio/src/orders/draft';

const resources = studioResources();
const bus = () => createOrder({ number: 'DEMO-ARCH-004', language: 'zh', layout: 'artic-4' }, resources);
const name = { zh: '后门呼叫', en: 'Rear call' };
const verify = (p: StudioProject) => {
  const ids = inspectBatch(p).filter(r => !r.reason).map(r => r.id);
  return ids.length ? confirmSources(p, ids, '合成位置对照 Q3') : p;
};
async function roundTrip(p: StudioProject) {
  const bytes = await encodeEngineering(saveRevision(p, 'west-' + p.manifest.workingSave, '2026-12-28T04:00:00.000Z'), resources);
  const result = await openEngineering(bytes, resources);
  if (result.status === 'protected') throw Error(result.issues.join());
  return result.project;
}

it('indexes every role, control door and both sides including the shared buzzer and driver, independent from STOP labels', () => {
  const catalog = deviceCatalog(bus());
  expect(new Set(catalog.map(item => item.role))).toEqual(new Set([
    'power','door','button','switch','obstruction','indicator','driver','buzzer',
  ]));
  expect(catalog.find(d => d.id === 'enable')).toMatchObject({ doors: ['D2','D3','D4'], status: 'present', quantity: 1 });
  expect(catalog.find(d => d.id === 'driver')?.role).toBe('driver');
  expect(catalog.find(d => d.id === 'stop')).toMatchObject({ role: 'button', side: 'inside', quantity: 12 });
  expect(catalog.find(d => d.id === 'out2')).toMatchObject({ side: 'outside', doors: ['D2'] });
});

it('retains a combination pictogram for S02 without making an indoor switch a boarding input', async () => {
  const p = bus();
  const fields = { role: 'button', name, service: 'alight', symbol: 'combo', quantity: 2 } as const;
  const { project, id } = addDevice(p, { ...fields,
    placement: { ...mountingPreset(p, 'D2', 'wall'), u: .32, height: 1580 } });
  expect(availableScenes(project).filter(s => s.candidates.includes(id)).map(s => s.id)).toEqual(['S02']);
  const ready = previewOrder(await roundTrip(verify(configureScene(project, 'S02', [id]))));
  expect(byId(ready.buttons, id)).toMatchObject({ service: 'alight', symbol: 'combo', quantity: 2 });
  expect(byId(ready.scenes, 'S02').buttons).toEqual([id]);
  for (const code of ['S05','S13']) expect(byId(ready.scenes, code).buttons).toEqual(['combo']);
  expect(() => addDevice(p, { ...fields, placement: mountingPreset(p, 'D2', 'body') })).toThrow(/安装区/);
});

it('counts equivalent units once, refuses absent or unknown counts and undoes quantity and provenance together', async () => {
  const p = bus();
  const d = new OrderDraft(p, null);
  d.edit(reuseDevice(p, 'rear-pram', 1));
  expect(deviceRecord(d.project, 'rear-pram')!.quantity).toBe(2);
  expect(byId(d.project.scenarios.scenes, 'S12').buttons).toEqual(['rear-pram']);
  expect(d.project.vehicle.mounts).toEqual(p.vehicle.mounts);
  expect((await roundTrip(d.project)).devices.buttons).toEqual(d.project.devices.buttons);
  expect(() => reuseDevice(p, 'rear-pram', -1)).toThrow();
  expect(() => reuseDevice(p, 'driver', 1)).toThrow();
  d.undo();
  expect(d.project).toEqual(p);
  d.redo();
  expect(deviceRecord(d.project, 'rear-pram')!.quantity).toBe(2);
});

it('creates a real scoped control, one sensor and independent channels with stable ids, and prevents duplicates', async () => {
  const p = bus();
  const toggle = addDevice(p, { role: 'switch', kind: 'stroller', doors: ['D1','D4'], name });
  const first = initialChange(toggle.project, { ...p.order.initial, on: [toggle.id] });
  expect(controlScope(first, toggle.id)).toEqual(['D1','D4']);
  const revised = setControlScope(first, toggle.id, ['D2']);
  expect(controlScope(revised, toggle.id)).toEqual(['D2']);
  expect(controlScope(revised, 'stroller')).toEqual(['D2']);
  expect(() => setControlScope(first, toggle.id, ['D1','D1'])).toThrow();
  expect(() => setControlScope(first, toggle.id, ['D5'])).toThrow();
  const sensor = addDevice(revised, { role: 'obstruction', door: 'D1' });
  const panel = addDevice(sensor.project, { role: 'indicator', icon: 'bell' });
  const copy = await roundTrip(verify(panel.project));
  expect(deviceCatalog(copy).some(item => item.id === panel.id)).toBe(true);
  const sim = new Simulation(previewOrder(copy));
  expect(sim.switches).toContain(toggle.id);
  expect(sim.order.doors[1]!.holds).toContain(toggle.id);
  expect(sim.order.doors[0]!.sensor).toEqual({ before: true, during: true });
  expect(() => addDevice(p, { role: 'obstruction', door: 'D2' })).toThrow();
  expect(() => addDevice(p, { role: 'indicator', icon: 'driver' })).toThrow();
  expect(() => addDevice(p, { role: 'buzzer' })).toThrow();
  expect(() => addDevice(p, { role: 'obstruction', door: 'missing' })).toThrow();
  expect(() => addDevice(p, { role: 'button', service: 'door', symbol: 'stop',
    placement: mountingPreset(p, 'D1', 'leaf'), quantity: 1, name })).toThrow();
});

it('puts a new real button on one compatible surface, supports explicit representatives and disallows a second logical clone', async () => {
  const p = bus();
  const options = { role: 'button', service: 'alight', symbol: 'stroller', quantity: 2,
    name, placement: mountingPreset(p, 'D4', 'pole') } as const;
  const created = addDevice(p, options);
  expect(created.project.devices.buttons.length).toBe(p.devices.buttons.length + 1);
  expect(() => addDevice(created.project, options)).toThrow();
  expect(() => addDevice(p, { ...options, placement: mountingPreset(p, 'D4', 'body') })).toThrow();
  expect(() => addDevice(p, { ...options, quantity: 0 })).toThrow();
  const selected = configureScene(created.project, 'S12', [created.id]);
  const verified = verify(await roundTrip(selected));
  const o = previewOrder(verified);
  expect(byId(o.scenes,'S12').buttons).toEqual([created.id]);
  expect(byId(o.buttons,created.id)).toMatchObject({ door: 'D4', quantity: 2, mount: 'pole' });
  const sim = new Simulation(o);
  sim.advance(0, [{ kind: 'press', id: created.id }]);
  expect(sim.events.some(e => e.kind === 'accepted')).toBe(true);
  const duplicate = structuredClone(created.project);
  duplicate.rules.inputs.find(r => r.button === created.id)!.group = 'rear-with-pram';
  expect(() => configureScene(duplicate, 'S12', [created.id,'rear-pram'])).toThrow(/代表/);
  expect(() => configureScene(p, 'S01', ['rear-pram'])).toThrow();
  expect(() => configureScene(p, 'S11', ['rear-stop','rear-stop'])).toThrow();
  expect(() => configureScene(p, 'S05', ['access'])).toThrow();
  expect(parseCustomer(o)).toEqual(o);
});

it('turns one scene off without disabling a shared control or its other scene and restores on re-selection', async () => {
  const p = bus();
  const codes = availableScenes(p);
  expect(codes.map(x => x.id)).toEqual(Array.from({ length: 13 }, (_, i) => 'S' + String(i + 1).padStart(2,'0')));
  expect(codes.filter(s => s.candidates.includes('combo')).map(s => s.id)).toEqual(['S05','S13']);
  const q = await roundTrip(configureScene(p, 'S05', []));
  expect(q.scenarios.scenes.some(s => s.id === 'S05')).toBe(false);
  expect(byId(previewOrder(verify(q)).scenes,'S13').buttons).toEqual(['combo']);
  const r = configureScene(q, 'S05', ['combo']);
  expect(byId(previewOrder(verify(r)).scenes, 'S05').buttons).toEqual(['combo']);
  const solo = changeLayout(r, 'solo-2', [{ from: 'D1', to: 0 }, { from: 'D2', to: 1 }]);
  expect(availableScenes(solo).filter(s => ['S11','S12'].includes(s.id)).every(s => !s.enabled && !s.candidates.length)).toBe(true);
  expect(() => configureScene(solo, 'S12', ['rear-pram'])).toThrow();
});

it('retains removed equipment internally, identifies dependencies and never discards the old project', async () => {
  const p = bus();
  const before = structuredClone(p);
  const changes = impactOf(p, ['combo']);
  expect(changes.filter(r => r.kind === 'Scene').map(r => r.id)).toEqual(['S05','S13']);
  const removed = await roundTrip(removeDevice(p,'combo'));
  expect(removed.devices.buttons.some(b => b.id === 'combo')).toBe(false);
  expect(removed.studio.removed?.some(row => row.id === 'combo')).toBe(true);
  expect(removed.sources.pending.filter(e => e.target === 'combo')).toHaveLength(2);
  expect(() => previewOrder(removed)).toThrow();
  const driver = removeDevice(p, 'driver');
  expect(driver.sources.pending.some(g => g.target === 'driver' && g.expected === 'Channel')).toBe(true);
  const ref = referenceOrder(await roundTrip(driver),'R-1');
  expect(ref.sources.pending.some(g => g.target === 'driver')).toBe(true);
  expect(p).toEqual(before);
  expect(() => removeDevice(p, 'vehicle')).toThrow();
  const without = removeDevice(p, 'cab-buzzer');
  expect(deviceRecord(without, 'cab-buzzer')!.status).toBe('absent');
  expect(deviceRecord(addDevice(without, { role: 'buzzer' }).project,'cab-buzzer')!.status).toBe('present');
});

it.each(['solo-2','solo-3','artic-3','artic-4'] as const)('keeps every wall preset independently reachable on %s', async layout => {
  const p = createOrder({ number:'WALLS', layout, language:'zh' }, resources);
  for (const anchor of p.vehicle.mounts.filter(m => m.mount === 'wall')) {
    expect(p.vehicle.mounts.filter(m => samePoint(m, anchor))).toEqual([anchor]);
    const moved = moveMount(p, anchor.id, { ...anchor, height: 1850 });
    const back = moveMount(moved, anchor.id, anchor);
    expect(back.vehicle).toEqual(p.vehicle);
  }
  // Previously saved orders can contain coincident anchors. Opening an
  // older order must preserve their authored coordinates and provenance.
  const legacy = structuredClone(p);
  byId(legacy.vehicle.mounts, 'mount-access').height = 1220;
  expect(byId(legacy.vehicle.mounts, 'mount-in2').height).toBe(1220);
  const reopened = await roundTrip(legacy);
  expect(reopened.vehicle.mounts).toEqual(legacy.vehicle.mounts);
  expect(reopened.sources).toEqual(legacy.sources);
});

it('fits anchor presets to supported zones without detaching a moving panel', () => {
  const p = bus();
  for (const type of ['body', 'leaf', 'pole', 'wall'] as const) {
    const preset = mountingPreset(p,'D2',type);
    expect(preset.mount).toBe(type);
    expect(preset.leaf).toBe(type === 'leaf' ? 'D2-leaf-1' : null);
    expect(preset.height).toBeGreaterThanOrEqual(600);
  }
  const mount = byId(p.vehicle.mounts,'mount-out2');
  expect(() => moveMount(p, mount.id, { ...mount, u: 1.01 })).toThrow();
  expect(() => moveMount(p, mount.id, { ...mount, height: 599 })).toThrow();
});

it('keeps the selected leaf, excludes only the current mount and detects exhausted presets', () => {
  const p = bus();
  const current = { ...byId(p.vehicle.mounts, 'mount-out2'), leaf: 'D2-leaf-2' };
  const active = { ...mountingPreset(p, 'D2', 'leaf'), id: current.id, leaf: current.leaf };
  p.vehicle.mounts = p.vehicle.mounts.filter(m => m.id !== active.id);
  p.vehicle.mounts.push(active);
  expect(availablePoint(p, 'D2', 'leaf', current)).toMatchObject({ leaf: active.leaf, u: active.u });
  active.height = 1840;
  for (const height of [1220, 1020, 1410, 880, 1600]) {
    for (const u of [.56, .24, .76, .42, .9]) {
      p.vehicle.mounts.push({ ...active, id: 'other-' + p.vehicle.mounts.length, height, u });
    }
  }
  expect(availablePoint(p, 'D2', 'leaf', current)).toBeUndefined();
  expect(availablePoint(p, 'D2', 'leaf')).toMatchObject({ leaf: 'D2-leaf-1' });
});

it('refuses to pile a relocated independent device onto an occupied point', () => {
  const p = bus();
  const existing = byId(p.vehicle.mounts,'mount-rear-pram');
  const other = byId(p.vehicle.mounts,'mount-access');
  expect(() => moveMount(p, other.id, existing)).toThrow(/重叠/);
});

it.each(['enable','stroller'] as const)('keeps the pending %s bindings with their source when the preceding control is moved', async kind => {
  const { project, id } = addDevice(bus(), { role: 'switch', kind, name, doors: ['D2'] });
  const lost = removeDevice(project, id);
  const policy = lost.rules.policies.find(r => r.door === 'D2')!;
  const fields = kind==='stroller' ? ['/holds/1'] : ['/outside/requires/1/id','/inside/requires/1/id'];
  const prior = fields.map(field=>lost.sources.records.find(r=>r.owner===policy.id && r.field===field)!);
  expect(prior.every(row=>row.checkedValue===id)).toBe(true);
  const moved = await roundTrip(setControlScope(lost,kind,['D3']));
  for (const row of prior) {
    const field = row.field.replace('/1','/0');
    expect(moved.sources.pending).toContainEqual(expect.objectContaining({ owner:policy.id,field,target:id,expected:'Switch' }));
    expect(byId(moved.sources.records,row.id)).toEqual({ ...row,field,current:row.current.replace(row.field,field) });
  }
  expect(controlScope(moved,kind)).toEqual(['D3']);
  expect(lost.sources.pending.map(g=>g.field)).toEqual(expect.arrayContaining(fields));
  expect(()=>previewOrder(verify(moved))).toThrow();
});

it('retains the evidence for each switch condition when another is removed from its door', async () => {
  const { project, id } = addDevice(bus(), { role:'switch', kind:'enable',name,doors:['D2'] });
  const policy = project.rules.policies.find(r=>r.door==='D2')!;
  const base = project.sources.records.find(r=>r.owner===policy.id)!;
  const fields = ['/inside/requires/0/id','/inside/requires/1/id','/inside/requires/1/on'];
  const reviews = fields.map((field,i)=>({ ...base,field,current:base.current+field,id:'audit-'+i,
    checkedValue:['enable',id,true][i]!,note:'依据 '+i,state:'verified' as const }));
  project.sources.records.push(...reviews);
  const moved = await roundTrip(setControlScope(project,'enable',['D3']));
  expect(moved.studio.previousFields).toContainEqual(reviews[0]);
  for (const row of reviews.slice(1)) expect(byId(moved.sources.records,row.id)).toEqual({
    ...row,field:row.field.replace('/1/','/0/'),current:row.current.replace(row.field,row.field.replace('/1/','/0/')),
  });
});

it('reorders scene representatives by button identity, preserving the basis for each review', async () => {
  const { project, id } = addDevice(bus(), { role:'button', service:'alight', symbol:'stroller', quantity:1,
    name, placement:mountingPreset(bus(),'D4','pole') });
  const order = configureScene(project,'S12',['rear-pram',id]);
  const base = order.sources.records.find(r=>r.owner==='S12')!;
  const reviews = ['rear-pram',id].map((checkedValue,i)=>({ ...base,field:'/buttons/'+i,current:base.current+'/buttons/'+i,
    checkedValue, id:'scene-evidence-'+i,note:'位置 '+i,state:'verified' as const }));
  order.sources.records.push(...reviews);
  const swapped = await roundTrip(configureScene(order,'S12',[id,'rear-pram']));
  for (const [i,row] of reviews.entries()) expect(byId(swapped.sources.records,row.id)).toEqual({
    ...row,field:'/buttons/'+(1-i),current:base.current+'/buttons/'+(1-i),
  });
  const one = await roundTrip(configureScene(swapped,'S12',['rear-pram']));
  expect(byId(one.sources.records,reviews[0]!.id)).toEqual(reviews[0]);
  expect(one.studio.previousFields!.some(r=>r.id===reviews[1]!.id && r.checkedValue===id)).toBe(true);
});
