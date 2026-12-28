import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import type { ExchangeSample } from '../packages/project/src/exchange';

// This fixture tool handles only bytes made from these fixed logical
// members. It has no external file argument, import, migration or editing.
const members = {
  order: 'order.json', vehicle: 'vehicle.json', devices: 'devices.json',
  rules: 'rules.json', scenarios: 'scenarios.json', translations: 'translations.json',
  verification: 'verification.json', sources: 'sources.json', assets: 'assets/references.json',
} as const;
const keys = Object.keys(members) as (keyof typeof members)[];
const encode = (x: unknown) => Buffer.from(JSON.stringify(x, null, 2) + '\n');
export const digest = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');
function description(p: ExchangeSample) {
  return { ...p.manifest, files: keys.map(key => {
    const bytes = encode(p[key]);
    return { path: members[key], bytes: bytes.length, sha256: digest(bytes) };
  }) };
}

export async function packageSample(p: ExchangeSample) {
  const zip = new JSZip();
  const options = { date: new Date('2000-01-01T00:00:00Z'), createFolders: false };
  zip.file('manifest.json', encode(description(p)), options);
  for (const key of keys) zip.file(members[key], encode(p[key]), options);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

export async function verifySampleBytes(bytes: Buffer, expected: ExchangeSample) {
  // Only unpack our own deterministic output. A different byte sequence
  // never reaches a parser intended for known test fixtures.
  assert.ok(bytes.equals(await packageSample(expected)), 'Different sample bytes');
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  assert.deepEqual(Object.keys(zip.files).sort(), ['manifest.json', ...Object.values(members)].sort());
  const read = (path: string) => zip.file(path)!.async('nodebuffer');
  const manifest: ReturnType<typeof description> = JSON.parse((await read('manifest.json')).toString());
  assert.deepEqual(manifest, description(expected));
  const { files, ...identity } = manifest;
  const parts = await Promise.all(keys.map(async key => {
    const path = members[key];
    const data = await read(path);
    const row = files.find(item => item.path === path)!;
    assert.equal(data.length, row.bytes);
    assert.equal(digest(data), row.sha256);
    return [key, JSON.parse(data.toString())] as const;
  }));
  const snapshot = { manifest: identity, ...Object.fromEntries(parts) } as ExchangeSample;
  assert.deepEqual(snapshot, expected);
  return { snapshot, manifest, sha256: digest(bytes), bytes: bytes.length };
}
