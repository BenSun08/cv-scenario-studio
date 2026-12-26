import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { archive, llvmArchive, sha, verifyZip } from '../../tools/portable.mjs';

const msvc = 'x86_64-pc-windows-msvc';
const llvm = 'x86_64-pc-windows-gnullvm';

async function fixture(target, files = {}) {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify({ target, files }));
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('compiler variants cannot be packaged over each other or exercised as the other target', async () => {
  assert.notEqual(archive, llvmArchive);
  for (const [source, expected] of [[msvc, llvm], [llvm, msvc]]) {
    const zip = await fixture(source);
    await assert.rejects(verifyZip(zip, sha(zip), expected), /unexpected Windows target/);
  }
});

test('reject the wrong checksum, missing loader, extra payload and unrecognized targets', async () => {
  const broken = await fixture('unknown');
  await assert.rejects(verifyZip(broken, '0'.repeat(64), llvm), /unexpected ZIP digest/);
  await assert.rejects(verifyZip(broken, sha(broken), llvm), /target/);
  const names = ['CV-Scenario-Studio.exe', 'README.txt', 'DEPENDENCIES.txt', 'LICENSE.txt'];
  const manifest = Object.fromEntries(names.map(name => [name, {}]));
  const missing = await fixture(llvm, manifest);
  await assert.rejects(verifyZip(missing, sha(missing), llvm), /unexpected file list/);
  const extra = await fixture(msvc, { ...manifest, 'internal.zip': {} });
  await assert.rejects(verifyZip(extra, sha(extra), msvc), /unexpected file list/);
});

test('a substituted loader is rejected even when its manifest and ZIP checksums agree', async () => {
  const zip = new JSZip();
  const files = {};
  const header = Buffer.alloc(128);
  header.write('MZ');
  header.writeUInt32LE(64, 60);
  header.write('PE', 64);
  header.writeUInt16LE(0x8664, 68);
  for (const name of ['CV-Scenario-Studio.exe', 'README.txt', 'DEPENDENCIES.txt', 'LICENSE.txt', 'WebView2Loader.dll']) {
    files[name] = { bytes: header.length, sha256: sha(header) };
    zip.file(name, header);
  }
  zip.file('manifest.json', JSON.stringify({ target: llvm, files }));
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  await assert.rejects(verifyZip(bytes, sha(bytes), llvm), /unexpected WebView2 loader/);
});
