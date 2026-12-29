import { expect, it } from 'vitest';
import { byId, parseCustomer } from '@cv/core';
import {
  addDevice, configureProfile, confirmSources, createOrder, deviceProfile, encodeEngineering, inspectBatch,
  makeIcon, openEngineering, previewOrder, referenceOrder, removeDevice, type StudioProject,
} from '@cv/project';
import { studioResources } from '../../tools/resource-catalog';

const resources = studioResources();
const note = 'INTERNAL-ENGINEERING-REMARK';
const material = 'PART-PRIVATE-551';
const model = 'DESIGN-SECRET-INTERNAL';
const profile = { note, model, material, face: { shape: 'square', color: '#169fc0', finish: 'steel', pattern: 'ring',
  asset: null } } as const;
const bus = () => createOrder({ number: 'A-1', layout: 'solo-3', language: 'zh' }, resources);
const icon = () => makeIcon(2,1,new Uint8Array([255,120,20,255,0,30,64,255]));
const verify = (p: StudioProject) => {
  const ids = inspectBatch(p).filter(r => !r.reason).map(r => r.id);
  return ids.length ? confirmSources(p, ids, '合成外观图 A') : p;
};
it('retires a confirmed device detail after an internal edit without invalidating unrelated playback', async () => {
  const p = bus();
  const owner = p.devices.channels[0]!.id;
  const q = configureProfile(p, owner, { ...profile, face: null });
  const id = q.studio.profiles!.find(row => row.owner === owner)!.id;
  const record = q.sources.records.find(row => row.owner === id && !row.field)!;
  const manual = verify(configureProfile(q, owner, { ...deviceProfile(q, owner), model: 'Model 2' }));
  const same = configureProfile(manual, owner, deviceProfile(manual, owner));
  expect(inspectBatch(same)).toEqual([]);
  for (const update of [{ model: 'Model 3' }, { material: 'Alternate part' }, { note: 'Corrected note' }]) {
    const next = configureProfile(manual, owner, { ...deviceProfile(manual, owner), ...update });
    const reopened = await round(next);
    expect(inspectBatch(reopened).map(r => r.id)).toEqual([record.id]);
    expect(reopened.sources.records.find(r => r.id === record.id)!.note).not.toBe('合成外观图 A');
    expect(previewOrder(verify(reopened))).toEqual(previewOrder(manual));
  }
  expect(inspectBatch(manual)).toEqual([]);
});

const round = async (p: StudioProject) => {
  const doc = await openEngineering(await encodeEngineering(p,resources),resources);
  if (doc.status === 'protected') throw Error(doc.issues.join());
  return doc.project;
};

it('keeps internal part data out of the customer view through saved and newly inherited orders', async () => {
  const p = bus();
  const next = configureProfile(p,'combo', profile);
  const reopened = await round(next);
  expect(deviceProfile(reopened,'combo')).toEqual(profile);
  expect(byId(reopened.devices.buttons,'combo').material).toBe(material);
  expect(p.assets).toEqual(reopened.assets);
  const body = JSON.stringify(previewOrder(verify(reopened)));
  for (const value of [note,model,material,'reference','overridden','appearance-internal']) expect(body).not.toContain(value);
  expect(byId(previewOrder(verify(reopened)).buttons, 'combo').face).toMatchObject({ color: '#169fc0', shape: 'square' });
  const copy = referenceOrder(reopened,'NEXT');
  const mapped = copy.studio.mapping!.find(m => m.from === 'combo')!.to;
  expect(deviceProfile(await round(copy),mapped)).toEqual(profile);
  expect(byId(previewOrder(verify(copy)).buttons,mapped).face?.finish).toBe('steel');
  expect(() => configureProfile(p,'driver', profile)).toThrow();
  expect(() => configureProfile(p,'combo', { ...profile, face: { ...profile.face, color: 'url(file:///bad)' } })).toThrow();
});

it('binds a validated inert pixel resource and includes only the active face, without an external reference', async () => {
  const p = bus();
  const data = await icon();
  const face = { ...profile.face, pattern: 'custom' as const, asset: data.id };
  const saved = await round(configureProfile(p,'combo',{ ...profile, face }, data));
  const o = previewOrder(verify(saved));
  expect(byId(o.buttons,'combo').face?.image).toEqual({ width: 2, height: 1, rgba: '/3gU/wAeQP8=' });
  expect(JSON.stringify(o)).not.toContain(data.sha256);
  expect(parseCustomer(o)).toEqual(o);
  const cleared = await round(configureProfile(saved,'combo',profile));
  expect(JSON.stringify(previewOrder(verify(cleared)))).not.toContain(data.rgba);
  const added = addDevice(p, { role: 'indicator', icon: 'cane' });
  const channel = configureProfile(added.project, added.id, { ...profile, face: null });
  expect(deviceProfile(channel,added.id).note).toBe(note);
  expect((await round(removeDevice(channel,added.id))).studio.removed?.at(-1)?.profile?.model).toBe(model);
});

it('rejects inconsistent dimensions, untrusted URLs, hidden active fields and resource tampering', async () => {
  const p = bus();
  const data = await icon();
  await expect(makeIcon(1,1,new Uint8Array(8))).rejects.toThrow();
  await expect(makeIcon(0,0,new Uint8Array())).rejects.toThrow();
  await expect(makeIcon(1024,1024,new Uint8Array(4))).rejects.toThrow();
  const face = { ...profile.face, pattern: 'custom' as const, asset: data.id };
  expect(() => configureProfile(p,'combo',{ ...profile,face })).toThrow();
  const q = configureProfile(p,'combo',{ ...profile, face }, data);
  for (const patch of [{ width: 3 }, { rgba: 'AAAAAABBAAA=' }, { rgba: 'file:///x.png' },
    { sha256: '0'.repeat(64) }, { javascript: 'alert(1)' }]) {
    const copy = structuredClone(q);
    Object.assign(copy.assets.icons![0]!,patch);
    await expect(encodeEngineering(copy,resources)).rejects.toThrow();
  }
  const invalid = previewOrder(verify(q));
  byId(invalid.buttons,'combo').face!.image!.rgba = 'data:image/svg+xml,x';
  expect(() => parseCustomer(invalid)).toThrow();
});
