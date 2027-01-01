import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { archive, llvmArchive, sha, verifyZip } from '../../tools/portable.mjs';

const msvc = 'x86_64-pc-windows-msvc';
const llvm = 'x86_64-pc-windows-gnullvm';

test('the native host has its own milestone identity for both portable variants', () => {
  const file = name => readFileSync('apps/studio/src-tauri/' + name, 'utf8');
  const app = JSON.parse(file('tauri.conf.json'));
  const milestone = archive.match(/-(M\d+)-Windows-Lite\.zip$/)?.[1];
  assert.ok(milestone && llvmArchive.includes('-' + milestone + '-Windows-Lite-LLVM'));
  assert.equal(app.identifier, 'io.github.bensun08.cv-studio.' + milestone.toLowerCase());
  assert.equal(app.version, '0.' + milestone.slice(1) + '.0-' + milestone.toLowerCase());
  assert.ok(file('Cargo.toml').includes('version = "' + app.version + '"'));
  assert.ok(file('src/main.rs').includes('"' + app.productName + ' · ' + milestone + '"'));
});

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

test('recover the embedded editor and reject stale UI, player, policy and truncated data', async () => {
  const { brotliCompressSync: compress } = await import('node:zlib');
  const { verifyEmbedded } = await import('../../tools/embedded.mjs');
  const template = Buffer.from('<p>synthetic player</p>');
  const customer = Buffer.from('<p>formal player</p>');
  const html = '<!doctype html><style>body{margin:0}</style><script>"' + template.toString('base64') +
    '";"' + customer.toString('base64') + '"</script>';
  const csp = Buffer.from('sha256-synthetic');
  const native = Buffer.from(html.replace('<style>', '<style nonce="__TAURI_STYLE_NONCE__">'));
  const editor = compress(native);
  const policy = compress(csp);
  const binary = Buffer.concat([Buffer.from('prefix'), editor, policy]);
  const positions = { html: [6, editor.length], txt: [6 + editor.length, policy.length] };
  const input = { html, template, customer, csp };
  assert.deepEqual(verifyEmbedded(binary, positions, input), {
    editor: sha(native), playerTemplate: sha(template), customerTemplate: sha(customer), previewPolicy: sha(csp),
  });
  assert.throws(() => verifyEmbedded(binary, positions, { ...input, html: html.replace('margin:0', 'margin:1px') }), /embedded editor/);
  assert.throws(() => verifyEmbedded(binary, positions, { ...input, template: Buffer.from('other') }), /embedded player/);
  assert.throws(() => verifyEmbedded(binary, positions, { ...input, customer: Buffer.from('other') }), /embedded customer/);
  assert.throws(() => verifyEmbedded(binary, positions, { ...input, csp: Buffer.from('other') }), /preview policy/);
  assert.throws(() => verifyEmbedded(binary.subarray(0, -1), positions, input), /out of bounds/);
});

test('a recovery trial rejects the manual branch, reused identities or a lost input', async () => {
  const { verifyRecovery } = await import('../../tools/windows-orders.mjs');
  const make = (snapshot, history, workingSave) => ({
    manifest: { id: 'synthetic-order', snapshot, workingSave }, studio: { history, savedAt: 'test' },
    order: { initial: { on: ['release-key'] } },
  });
  const manual = make('manual',['base'],10);
  const automatic = make('auto',['base'],10);
  const recovered = make('recovered',['base','auto'],11);
  verifyRecovery(manual,automatic,recovered);
  assert.throws(() => verifyRecovery(manual,manual,recovered));
  assert.throws(() => verifyRecovery(manual,automatic,make('recovered',['base','manual'],11)));
  assert.throws(() => verifyRecovery(manual,automatic,make('auto',['base','auto'],11)));
  assert.throws(() => verifyRecovery(manual,automatic,make('manual',['base','auto'],11)));
  recovered.order.initial.on = [];
  assert.throws(() => verifyRecovery(manual,automatic,recovered));
});

test('a native M5 rehearsal must retain its original and produce exactly one separate edited copy', async t => {
  const { mkdtempSync, rmSync, writeFileSync, copyFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { readRuleCopy } = await import('../../tools/windows-orders.mjs');
  const dir = mkdtempSync(join(tmpdir(),'cv-native-rule-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const original = join(dir,'ORBIT-417.cvproj');
  const save = join(dir,'ORBIT-417-save-10.cvproj');
  const input = Buffer.from('source');
  writeFileSync(original,input);
  assert.throws(()=>readRuleCopy(dir,input),/one manual/);
  copyFileSync(original,save);
  assert.throws(()=>readRuleCopy(dir,input),/unchanged/);
  writeFileSync(save,'edited');
  assert.equal(readRuleCopy(dir,input).toString(),'edited');
  writeFileSync(original,'lost');
  assert.throws(()=>readRuleCopy(dir,input),/original/);
  writeFileSync(original,input);
  writeFileSync(join(dir,'extra.cvproj'),'other');
  assert.throws(()=>readRuleCopy(dir,input),/one manual/);
});

test('a Windows scale sample needs the matching tier and distinguishes refusal from playable feedback', async () => {
  const { verifyScalePreview } = await import('../../tools/windows-scale.mjs');
  const ok = 'M5 scale UIA small preview ms 2391 D3 response ms 327';
  const refusal = 'M5 scale UIA large refused encoded payload ms 9401';
  verifyScalePreview('small',ok+'\r\n');
  verifyScalePreview('medium',ok.replace('small','medium'));
  verifyScalePreview('large',refusal);
  for (const incomplete of ['',ok.replace('small','medium'),ok.slice(0,-4),ok+'\n'+ok,refusal])
    assert.throws(()=>verifyScalePreview('small',incomplete));
  assert.throws(()=>verifyScalePreview('large',ok.replace('small','large')));
  assert.throws(()=>verifyScalePreview('medium',refusal.replace('large','medium')));
});
