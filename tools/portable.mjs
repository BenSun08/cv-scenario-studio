import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';

export const archive = 'deliverables/internal/CV-Scenario-Studio-M2-Windows-Lite.zip';
export const llvmArchive = 'deliverables/internal/CV-Scenario-Studio-M2-Windows-Lite-LLVM.zip';
export const executable = 'CV-Scenario-Studio.exe';
export const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// webview2-com-sys 0.39.1, x64. Check against the SDK separately from the
// package manifest so a stale build-directory DLL cannot be relabelled.
const loaderSha = '86545b66cdb0603bc26b626fb9ad610cb6e71f28d468f5ea66df23b03dda96d5';

export async function verifyZip(bytes, digest, expectedTarget) {
  assert.equal(sha(bytes), digest, 'unexpected ZIP digest');
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const manifest = JSON.parse(await zip.file('manifest.json').async('string'));
  const names = [executable, 'README.txt', 'LICENSE.txt', 'DEPENDENCIES.txt'];
  assert.equal(manifest.target, expectedTarget, 'unexpected Windows target');
  assert.match(manifest.target, /^x86_64-pc-windows-(msvc|gnullvm)$/, 'invalid Windows target');
  if (manifest.target.endsWith('gnullvm')) names.push('WebView2Loader.dll');
  assert.deepEqual(Object.keys(manifest.files).sort(), names.sort(), 'unexpected file list');
  assert.deepEqual(Object.keys(zip.files).sort(), [...names, 'manifest.json'].sort());
  const result = new Map();
  for (const name of [...names, 'manifest.json']) {
    const entry = zip.file(name);
    assert.equal(entry.unsafeOriginalName, name);
    const data = await entry.async('nodebuffer');
    if (name !== 'manifest.json') assert.deepEqual(manifest.files[name], { bytes: data.length, sha256: sha(data) });
    if (name === 'WebView2Loader.dll') assert.equal(sha(data), loaderSha, 'unexpected WebView2 loader');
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

export async function verifiedFiles(llvm = false) {
  const path = llvm ? llvmArchive : archive;
  const target = 'x86_64-pc-windows-' + (llvm ? 'gnullvm' : 'msvc');
  return verifyZip(readFileSync(path), readFileSync(path + '.sha256', 'utf8').split(' ')[0], target);
}
