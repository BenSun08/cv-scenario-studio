import { expect, it } from 'vitest';
import { byId } from '@cv/core';
import {
  applyTemplate, compareTemplate, configureProfile, confirmSources, createOrder, deviceProfile, digest,
  encodeEngineering, inspectBatch, openEngineering, previewOrder, referenceOrder, removeDevice, type StudioProject,
} from '@cv/project';
import { writeMembers } from '../../packages/project/src/engineering-zip';
import { studioResources } from '../../tools/resource-catalog';

const resources = studioResources();
const bus = () => createOrder({ number: 'DEMO-03', layout: 'solo-3', language: 'zh' }, resources);
const pin = (p: StudioProject, id = 'combo') => p.studio.profiles!.find(v => v.owner === id)!.template!;
const apply = (p: StudioProject, id = 'combo', v = '1.0.0') => applyTemplate(p,compareTemplate(p,id,v,resources),resources);
async function reopen(bytes: Uint8Array) {
  const file = await openEngineering(bytes,resources);
  if (file.status === 'protected') throw Error(file.issues.join());
  return file.project;
}

it('T1 stores values, exact resource pins and sources, without coupling a historical order to the next version', async () => {
  const bare = bus();
  const a = apply(bare);
  const record = pin(a);
  expect(record).toMatchObject({ role:'button', version:'1.0.0', catalog:'cv-workshop-t1', values:{
    model:'Aster B1', material:'DEMO-B-01', face:{ shape:'round', finish:'raised', color:'#126797' } } });
  expect(record.required).toEqual(expect.arrayContaining(['device-template-v1','device-faces-v1']));
  expect(record.resources[0]).toEqual(resources.find(x => x.id === 'extension-device-faces-1'));
  expect(a.manifest.required).toEqual(expect.arrayContaining(record.required));
  const row = a.sources.records.find(r=>r.owner === a.studio.profiles![0]!.id && !r.field)!;
  expect(row).toMatchObject({origin:'template', version:'1.0.0', state:'pending'});
  expect(row.locator).toContain(record.code);
  const bytes = await encodeEngineering(a,resources);
  const original = await digest(bytes);
  expect(pin(await reopen(bytes))).toEqual(record);
  const comparison = compareTemplate(a,'combo','2.0.0',resources);
  expect(comparison.previous).toEqual(record);
  expect(comparison.current.face?.shape).toBe('round');
  expect(comparison.next.values.face?.shape).toBe('square');
  expect(pin(a)).toBe(record);
  const b = applyTemplate(a,comparison,resources);
  expect(pin(b).version).toBe('2.0.0');
  expect(deviceProfile(b,'combo').material).toBe('DEMO-B-02');
  expect(b.devices.buttons.find(x=>x.id==='combo')!.symbol).toBe('combo');
  expect(b.rules).toEqual(bare.rules);
  expect(b.vehicle).toEqual(bare.vehicle);
  expect(b.order.initial).toEqual(bare.order.initial);
  expect(await digest(bytes)).toBe(original);
  expect(deviceProfile(await reopen(bytes),'combo')).toMatchObject({material:'DEMO-B-01',face:{shape:'round'}});
  expect(bare.studio.profiles).toBeUndefined();
  const check = confirmSources(b,inspectBatch(b).map(r=>r.id),'合成设备单 Q3');
  const projected = previewOrder(check);
  expect(byId(projected.buttons,'combo').face?.shape).toBe('square');
  for (const s of ['Aster B2','DEMO-B-02',record.code,record.catalog]) expect(JSON.stringify(projected)).not.toContain(s);
});

it('reuses a pin by value while preserving manual notes and marking differences without blindly updating', async () => {
  const first = apply(bus());
  const current = deviceProfile(first,'combo');
  const q = configureProfile(first,'combo',{...current, note:'PRIVATE-NOTE', model:'INTERNAL-ALT'});
  expect(pin(q).values.model).toBe('Aster B1');
  const choice = compareTemplate(q,'combo','1.0.0',resources);
  expect(choice.current.model).toBe('INTERNAL-ALT');
  expect(choice.next.values.model).toBe('Aster B1');
  expect(() => applyTemplate(q,compareTemplate(first,'combo','2.0.0',resources),resources)).toThrow(/重新比较/);
  const tampered = compareTemplate(q,'combo','2.0.0',resources);
  tampered.next.values.material = 'WRONG';
  expect(() => applyTemplate(q,tampered,resources)).toThrow();
  const inherited = referenceOrder(await reopen(await encodeEngineering(q,resources)),'OTHER');
  const mapped = inherited.studio.mapping!.find(m => m.from==='combo')!.to;
  expect(pin(inherited,mapped)).toEqual(pin(first));
  const b = apply(inherited,mapped,'2.0.0');
  expect(deviceProfile(b,mapped).note).toBe('PRIVATE-NOTE');
  expect(pin(q).version).toBe('1.0.0');
  const removed = removeDevice(b,mapped);
  expect((await reopen(await encodeEngineering(removed,resources))).studio.removed!.at(-1)!.profile!.template).toEqual(pin(b,mapped));
});

it('requires actual matching dependencies on the receiving machine and gives a protected recovery path', async () => {
  const p = apply(bus());
  const bytes = await encodeEngineering(p,resources);
  const asset = pin(p).resources[0]!;
  const older = resources.filter(r=>r.id !== asset.id);
  expect(() => compareTemplate(bus(),'combo','1.0.0',older)).toThrow(/兼容程序包/);
  expect(() => compareTemplate(p,'D2','1.0.0',resources)).toThrow();
  expect(() => compareTemplate(p,'combo','9.1.0',resources)).toThrow();
  for (const present of [older, [...older,{ ...asset,sha256:'a'.repeat(64) }]]) {
    const file = await openEngineering(bytes,present);
    expect(file.status).toBe('protected');
    expect(file.issues.join()).toContain(asset.sha256);
    expect(file.issues.join()).toContain('兼容程序包');
    expect(file).not.toHaveProperty('project');
    await expect(encodeEngineering(p,present)).rejects.toThrow();
  }
  const altered = structuredClone(p);
  pin(altered).resources[0]!.bytes++;
  await expect(encodeEngineering(altered,resources)).rejects.toThrow();
  const wrong = structuredClone(p);
  pin(wrong).role='switch';
  await expect(encodeEngineering(wrong,resources)).rejects.toThrow();
  const lost = structuredClone(p);
  lost.manifest.required = lost.manifest.required.filter(k=>k!=='device-template-v1');
  await expect(encodeEngineering(lost,resources)).rejects.toThrow();
  const future = structuredClone(p);
  future.manifest.required.push('future-equipment');
  pin(future).required.push('future-equipment');
  const protectedFile = await openEngineering(await writeMembers(future),resources);
  expect(protectedFile.status).toBe('protected');
  expect(protectedFile.issues.join()).toContain('future-equipment');
  expect(pin(await reopen(bytes))).toEqual(pin(p));
});

it('keeps non-button templates specific to their original hardware roles and channels', async () => {
  let p = bus();
  const targets = [p.devices.channels.find(c=>c.icon==='driver')!.id,p.devices.switches[0]!.id,
    p.devices.sensors[0]!.id,p.devices.buzzer.id,p.devices.channels.find(c=>c.icon!=='driver')!.id];
  const before = structuredClone(p.devices);
  for (const id of targets) {
    p = apply(p,id);
    expect(deviceProfile(p,id).face).toBeNull();
  }
  const reopened = await reopen(await encodeEngineering(p,resources));
  expect(reopened.devices).toEqual(before);
  expect(new Set(targets.map(id=>pin(reopened,id).role)).size).toBe(5);
});
