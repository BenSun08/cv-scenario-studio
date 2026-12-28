import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { digest, openEngineering, encodeEngineering, saveRevision } from '@cv/project';
import { makeSample, sampleResources } from '../../tools/m3-sample';
import { packageSample } from '../../tools/m3-sample-archive';

const resources = sampleResources();
const open = (b: Uint8Array) => openEngineering(b, resources);
const options = { createFolders: false };

async function mutate(edit: (zip: JSZip) => void) {
  const z = await JSZip.loadAsync(await packageSample(makeSample()));
  edit(z);
  return z.generateAsync({ type: 'uint8array' });
}

describe('M4-02 · bounded engineering archives', () => {
  it.each(['complete', 'pending'] as const)('reads compressed M3 %s without mutating it, and reopens an independent format 4 copy', async variant => {
    const original = makeSample(variant);
    const bytes = await packageSample(original);
    const before = await digest(bytes);
    const file = await open(bytes);
    if (file.status === 'protected') throw Error(file.issues.join());
    expect(file.status).toBe(variant === 'complete' ? 'ready' : 'pending');
    expect(file.sourceFormat).toBe(3);
    if (variant === 'pending') expect(file.issues.join()).toContain('former-enable');
    const saved = saveRevision(file.project, 'new-save', '2026-01-02T00:00:00.000Z');
    const copied = await open(await encodeEngineering(saved, resources));
    if (copied.status === 'protected') throw Error(copied.issues.join());
    expect(copied.sourceFormat).toBe(4);
    expect(copied.project).toEqual(saved);
    expect(copied.status).toBe(file.status);
    expect(copied.project.manifest).toMatchObject({ id: 'orbit-project', snapshot: 'new-save',
      revision: 2, workingSave: 10, parent: original.manifest.parent, deliveryRevision: null });
    expect(copied.project.studio.history).toContain(original.manifest.snapshot);
    const { manifest: _m, studio: _s, ...parts } = copied.project;
    expect({ ...parts, manifest: original.manifest }).toEqual(original);
    expect(await digest(bytes)).toBe(before);
  });
  it('gives only a checked summary for unknown required capabilities and exact missing resources', async () => {
    const unsupported = await open(await packageSample(makeSample('unsupported')));
    expect(unsupported).toMatchObject({ status: 'protected', summary: { orderId: 'ORBIT-417' } });
    expect(unsupported.issues.join()).toContain('split-service-v2');
    expect(unsupported).not.toHaveProperty('project');
    const changed = structuredClone(resources);
    changed[0]!.sha256 = '0'.repeat(64);
    for (const set of [resources.slice(1), changed]) {
      const blocked = await openEngineering(await packageSample(makeSample()), set);
      expect(blocked.status).toBe('protected');
      expect(blocked.issues.join()).toMatch(/tone-1.*fleet3.1/);
      expect(blocked).not.toHaveProperty('project');
    }
  });
  it.each(['../order.json', '/order.json', 'C:order.json', 'assets\\a', 'Order.json', 'assets/a.svg',
    'assets/script.js', 'assets/click.html', 'assets/remote.url', 'assets/wall.png'])('rejects %s', async path => {
    await expect(open(await mutate(z => z.file(path, '<script>bad</script>', options)))).rejects.toThrow();
  });
  it('checks manifest hashes, structure, capabilities and external content even with valid CRCs', async () => {
    await expect(open(await mutate(z => z.file('rules.json', '{}')))).rejects.toThrow(/rules.json/);
    await expect(open(await mutate(z => z.remove('order.json')))).rejects.toThrow();
    for (const edit of [
      (p: ReturnType<typeof makeSample>) => { p.manifest.required.shift(); },
      (p: ReturnType<typeof makeSample>) => { p.order.id = p.vehicle.id; },
      (p: ReturnType<typeof makeSample>) => { p.manifest.orderId = 'another'; },
      (p: ReturnType<typeof makeSample>) => { Object.assign(p.devices, { external: 'https://example.invalid' }); },
      (p: ReturnType<typeof makeSample>) => { p.assets.references[0]!.bytes = 2 ** 30; },
      (p: ReturnType<typeof makeSample>) => { p.sources.records[0]!.owner = 'missing'; },
    ]) {
      const p = makeSample();
      edit(p);
      await expect(open(await packageSample(p))).rejects.toThrow();
    }
  });
  it('rejects bad CRC, aliased local or central path, links, forged sizes, junk and truncation before use', async () => {
    const bytes = new Uint8Array(await packageSample(makeSample()));
    const view = new DataView(bytes.buffer);
    const central = view.getUint32(bytes.length - 6, true);
    for (const [pos, value] of [[14, 1], [30, 46], [central + 46, 46], [central + 38, 16],
      [central + 41, 160], [central + 27, 127], [central + 24, 1], [8, 12], [6, 1], [bytes.length - 12, 240]] as const) {
      const bad = bytes.slice();
      bad[pos] = bad[pos]! ^ value;
      await expect(open(bad)).rejects.toThrow();
    }
    await expect(open(bytes.slice(0, -1))).rejects.toThrow();
    await expect(open(Uint8Array.from([...bytes, 0]))).rejects.toThrow();
  });
  it('refuses streams that inflate beyond declared size even if both headers agree', async () => {
    const bytes = new Uint8Array(await packageSample(makeSample()));
    const view = new DataView(bytes.buffer);
    const central = view.getUint32(bytes.length - 6, true);
    view.setUint32(22, 1, true);
    view.setUint32(central + 24, 1, true);
    await expect(open(bytes)).rejects.toThrow();
  });
});

it('never silently trims inherited data or inserts missing fields while opening a project', async () => {
  const inherited = makeSample();
  inherited.order.note = '  preserve whitespace  ';
  await expect(open(await packageSample(inherited))).rejects.toThrow(/order.note/);
  const missing = makeSample();
  Reflect.deleteProperty(missing.order, 'language');
  await expect(open(await packageSample(missing))).rejects.toThrow(/order.language/);
});

it('preserves inert engineering text, flags an unsupported reader and rejects a fake resolved reference', async () => {
  const sample = makeSample();
  sample.order.note = '</script><img src="invalid"> & 合成记录';
  const opened = await open(await packageSample(sample));
  expect(opened).toMatchObject({ status: 'ready', project: { order: { note: sample.order.note } } });
  const newer = makeSample();
  Object.assign(newer.manifest, { format: 5, minimumReader: 5 });
  const readOnly = await open(await packageSample(newer));
  expect(readOnly.status).toBe('protected');
  expect(readOnly).not.toHaveProperty('project');
  const pending = makeSample('pending');
  const source = pending.sources.records.find(s => s.checkedValue === 'former-enable')!;
  source.state = 'verified';
  await expect(open(await packageSample(pending))).rejects.toThrow(/former-enable/);
});
