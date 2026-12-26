import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';

export const archive = 'deliverables/internal/CV-Scenario-Studio-M2-Windows-Lite.zip';
export const executable = 'CV-Scenario-Studio.exe';
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');

export async function verifyZip(bytes, digest) {
  assert.equal(sha(bytes), digest, 'unexpected ZIP digest');
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  const names = [executable, 'README.txt', 'LICENSE.txt', 'DEPENDENCIES.txt'];
  assert.match(manifest.target, /^x86_64-pc-windows-(msvc|gnullvm)$/);
  if (manifest.target.endsWith('gnullvm')) names.push('WebView2Loader.dll');
  assert.deepEqual(Object.keys(manifest.files).sort(), names.sort());
  assert.deepEqual(Object.keys(zip.files).sort(), [...names, 'manifest.json'].sort());
  const result = new Map();
  for (const name of [...names, 'manifest.json']) {
    const entry = zip.file(name);
    assert.equal(entry.unsafeOriginalName, name);
    const data = await entry.async('nodebuffer');
    if (name !== 'manifest.json') assert.deepEqual(manifest.files[name], { bytes: data.length, sha256: sha(data) });
    if (name.endsWith('.exe') || name.endsWith('.dll')) {
      assert.equal(data.toString('ascii', 0, 2), 'MZ');
      const pe = data.readUInt32LE(60);
      assert.equal(data.readUInt32LE(pe), 0x4550);
      assert.equal(data.readUInt16LE(pe + 4), 0x8664);
    }
    result.set(name, data);
  }
  return result;
}

export async function verifiedFiles() {
  return verifyZip(readFileSync(archive), readFileSync(archive + '.sha256', 'utf8').split(' ')[0]);
}
