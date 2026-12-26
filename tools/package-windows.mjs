import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import JSZip from 'jszip';
import { archive, executable, sha, verifiedFiles, verifyZip } from './portable.mjs';

const desktop = 'apps/studio/src-tauri';
const llvm = process.argv.includes('--gnullvm');
const target = 'x86_64-pc-windows-' + (llvm ? 'gnullvm' : 'msvc');
const release = join(process.env.CARGO_TARGET_DIR || desktop + '/target', llvm ? target : '', 'release');
const run = (tool, args) => execFileSync(tool, args, { encoding: 'utf8' }).trim();
const version = JSON.parse(readFileSync(desktop + '/tauri.conf.json', 'utf8')).version;
const tree = run('cargo', ['tree', '--locked', '--manifest-path', desktop + '/Cargo.toml', '--target', target,
  '--edges', 'normal', '--prefix', 'none', '--format', '{p} | {l}']);
const dependencies = [...new Set(tree.split(/\r?\n/).slice(1).map(line => line.replace(/ \(\*\)$/, '')))].sort();
const notices = ['react', 'react-dom', 'scheduler', 'three', 'zod', 'jszip', '@tauri-apps/api'].map(name => {
  const dir = 'node_modules/' + name;
  const pkg = JSON.parse(readFileSync(dir + '/package.json', 'utf8'));
  return name + ' ' + pkg.version + '\n' + readFileSync(dir + (name === '@tauri-apps/api' ? '/LICENSE-MIT' : name === 'jszip' ? '/LICENSE.markdown' : '/LICENSE'), 'utf8');
});
const files = new Map([
  [executable, readFileSync(join(release, 'cv-studio.exe'))],
  ['README.txt', readFileSync('tools/windows-readme.txt')],
  ['LICENSE.txt', readFileSync('LICENSE')],
  ['DEPENDENCIES.txt', Buffer.from([...notices, 'Rust · ' + target, ...dependencies].join('\n\n'))],
]);
if (llvm) files.set('WebView2Loader.dll', readFileSync(join(release, 'WebView2Loader.dll')));
const manifest = {
  version, target, edition: 'M2 Lite · internal', source: run('git', ['rev-parse', 'HEAD']),
  dirty: !!run('git', ['status', '--porcelain']),
  node: process.version, rust: run('rustc', ['--version']),
  inputs: Object.fromEntries(['package-lock.json', desktop + '/Cargo.lock', 'apps/studio/dist/index.html', 'apps/player/dist/index.html']
    .map(name => [name, sha(readFileSync(name))])),
  files: Object.fromEntries([...files].map(([name, data]) => [name, { bytes: data.length, sha256: sha(data) }])),
};
const zip = new JSZip();
files.set('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
for (const [name, bytes] of files) zip.file(name, bytes, { date: new Date('2026-01-01T00:00:00Z') });
const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
const digest = sha(bytes);
await verifyZip(bytes, digest);
mkdirSync(dirname(archive), { recursive: true });
writeFileSync(archive, bytes);
writeFileSync(archive + '.sha256', digest + '  ' + archive.split('/').at(-1) + '\n');
await verifiedFiles();
console.log(JSON.stringify({ ...manifest, zipBytes: bytes.length, sha256: digest }, null, 2));
