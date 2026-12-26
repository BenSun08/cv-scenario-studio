import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';

const html = 'CV-Scenario-Studio.html';
const name = 'CV-Scenario-Studio-M1.zip';
const expected = [html, 'README.txt', 'REHEARSAL.md'];
const build = readFileSync('dist/index.html');
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const checksum = bytes => hash(bytes) + '  ' + name + '\n';
const demoFiles = () => Object.fromEntries(expected.map(key => [key, key === html ? build : readFileSync('deliverables/m1/' + key)]));

test('the built document contains the original application notices and inline payloads', () => {
  const source = build.toString();
  const project = path => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
  const notices = source.match(/<template id="license-notices"><pre>([\s\S]*?)<\/pre><\/template>/)?.[1]
    .replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
  assert.ok(notices?.includes(project('LICENSE')), 'missing project license');
  const dependencies = JSON.parse(project('package-lock.json')).packages;
  for (const [location, pkg] of Object.entries(dependencies)) {
    if (/^(apps|packages)\//.test(location) || location.startsWith('node_modules/@cv/')) {
      assert.ok(!notices.includes('@cv/'), 'Studio metadata in M1 notices');
      continue;
    }
    if (!location || pkg.dev || pkg.optional || /\/(@types\/|csstype$)/.test(location)) continue;
    const packageName = location.split('node_modules/').at(-1);
    const license = packageName === '@react-three/fiber'
      ? project('docs/licenses/react-three-fiber-' + pkg.version + '.txt') : project(location + '/LICENSE');
    const item = packageName + '@' + pkg.version + ' · ' + pkg.license;
    assert.ok(notices.includes('\n' + item + '\n' + license), 'missing full notice for ' + item);
  }
  assert.equal(source.match(/data:image\/png;base64,/g)?.length, 8);
  assert.equal(source.match(/data:audio\/wav;base64,/g)?.length, 1);
  assert.ok(source.indexOf('<div id="root">') > 0 && source.indexOf('<div id="root">') < source.indexOf('<script'));
});

test('the real archive has an independently computed checksum, exact paths and identical contents', async () => {
  const path = 'deliverables/' + name;
  const bytes = readFileSync(path);
  assert.equal(readFileSync(path + '.sha256', 'utf8'), checksum(bytes));
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  assert.deepEqual(Object.keys(zip.files).sort(), expected);
  for (const [file, content] of Object.entries(demoFiles())) {
    assert.equal(zip.file(file).unsafeOriginalName, file);
    assert.equal((await zip.file(file).async('nodebuffer')).equals(content), true, file);
  }
  const { extractPackage } = await import('../../scripts/verify-package.mjs');
  const result = await extractPackage();
  try {
    assert.equal(result.sha256, hash(bytes));
    for (const [file, content] of Object.entries(demoFiles())) {
      assert.ok(readFileSync(join(result.directory, file)).equals(content), file);
    }
  } finally {
    rmSync(result.directory, { recursive: true });
  }
});

test('bilingual rehearsal identifies an untested target, every binding and both browsers', () => {
  // Only normalize line endings for semantic checks. Archive comparisons use raw bytes.
  const form = demoFiles()['REHEARSAL.md'].toString().replaceAll('\r\n', '\n');
  const readme = demoFiles()['README.txt'].toString();
  for (const text of [form, readme]) {
    for (const item of ['Windows', 'Edge', 'Chrome', 'SHA-256', 'Wheelchair', '轮椅', '演示复位', 'Demo Reset']) {
      assert.ok(text.includes(item), item);
    }
  }
  const questions = form.split('\n').filter(line => /^\d\. .*？ .*?\? ___$/.test(line));
  assert.equal(questions.length, 6, 'six presenter questions');
  ['orders', 'activation', 'Door 2', 'signals', 'repeat', 'transferred package'].forEach((term, i) => {
    assert.ok(questions[i].includes(term), term);
  });
  for (const state of ['Logic verified', 'Browser interaction and visuals accepted',
    'Target offline rehearsal accepted', 'Product owner decision']) {
    assert.ok(form.includes(state + ' | PENDING | |'), state);
  }
  for (const field of ['Exact Edge version', 'Exact Chrome version', 'Actual digest', 'Speaker sound',
    'Browser and steps', 'Expected and observed', 'Blocking', 'Actionable feedback', 'Owner, date']) {
    assert.ok(form.includes(field), field);
  }
  const decisions = form.split('\n').filter(line => line.startsWith('- [ ]'));
  assert.equal(decisions.length, 3);
  ['M1 accepted; M2 discovery may begin', 'M1 requires bounded Customer Demo corrections',
    'M1 does not justify M2 investment'].forEach((term, i) => assert.ok(decisions[i].includes(term), term));
  for (const order of 'ABC') {
    for (const type of ['Normal', 'Wheelchair', 'Stroller', 'Priority Area']) {
      const lines = form.split('\n').filter(line => line.startsWith('| ' + order + ' | ' + type + ' |'));
      assert.equal(lines.length, 1, order + ' ' + type);
      assert.match(lines[0], /alighting/);
      assert.equal(lines[0].includes('boarding'), ['Wheelchair', 'Stroller'].includes(type));
    }
  }
  for (const model of ['solo-2', 'solo-3', 'artic-3', 'artic-4']) assert.ok(form.includes('| ' + model + ' |'));
  assert.doesNotMatch(form, /\[x\]/i);
});

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'cv-package-test-'));
  t.after(() => rmSync(root, { recursive: true }));
  mkdirSync(join(root, 'dist'));
  mkdirSync(join(root, 'deliverables/m1'), { recursive: true });
  const path = join(root, 'deliverables', name);
  const files = demoFiles();
  for (const [key, value] of Object.entries(files)) {
    writeFileSync(join(root, key === html ? 'dist/index.html' : 'deliverables/m1/' + key), value);
  }
  return { root, path, files };
}

test('missing inputs fail without clearing other delivery files', async t => {
  const { packageOffline } = await import('../../scripts/package-offline.mjs');
  const { root, path } = fixture(t);
  const other = join(root, 'deliverables/other-file.txt');
  writeFileSync(other, 'retain');
  for (const file of ['dist/index.html', 'deliverables/m1/README.txt', 'deliverables/m1/REHEARSAL.md']) {
    const target = join(root, file);
    const value = readFileSync(target);
    rmSync(target);
    await assert.rejects(packageOffline(root), /ENOENT/);
    assert.equal(existsSync(path), false);
    assert.equal(readFileSync(other, 'utf8'), 'retain');
    writeFileSync(target, value);
  }
});

const variants = [
  ['missing entry', files => delete files['README.txt'], /entries/],
  ['extra entry', files => { files['.hidden'] = 'extra'; }, /entries/],
  ['wrong subdirectory', files => { files['demo/README.txt'] = files['README.txt']; delete files['README.txt']; }, /entries/],
  ['normalized alias', files => { files['../README.txt'] = files['README.txt']; delete files['README.txt']; }, /path|entries/],
  ['different HTML', files => { files[html] = 'other'; }, /mismatch.*html/],
  ['different instructions', files => { files['README.txt'] = 'other'; }, /mismatch.*README/],
  ['different form', files => { files['REHEARSAL.md'] = 'other'; }, /mismatch.*REHEARSAL/],
];
for (const [title, alter, pattern] of variants) {
  test('rejects a checksummed archive with ' + title, async t => {
    const { extractPackage } = await import('../../scripts/verify-package.mjs');
    const { root, path, files } = fixture(t);
    alter(files);
    const zip = new JSZip();
    for (const [key, value] of Object.entries(files)) zip.file(key, value, { createFolders: false });
    const content = await zip.generateAsync({ type: 'nodebuffer' });
    writeFileSync(path, content);
    writeFileSync(path + '.sha256', checksum(content));
    await assert.rejects(extractPackage(root), pattern);
  });
}

for (const [field, offset] of [['flags', 6], ['method', 8], ['CRC', 14], ['compressed size', 18], ['size', 22]]) {
  test('rejects stale local ' + field + ' with a matching archive digest', async t => {
    const { extractPackage } = await import('../../scripts/verify-package.mjs');
    const { root, path } = fixture(t);
    const bytes = readFileSync('deliverables/' + name);
    bytes[offset] ^= field === 'method' ? 8 : 1;
    writeFileSync(path, bytes);
    writeFileSync(path + '.sha256', checksum(bytes));
    await assert.rejects(extractPackage(root), /ZIP header/);
  });
}

test('rejects disagreements between the directory and local filenames', async t => {
  const { extractPackage } = await import('../../scripts/verify-package.mjs');
  const { root, path } = fixture(t);
  const bytes = readFileSync('deliverables/' + name);
  const last = bytes.lastIndexOf('README.txt');
  assert.ok(last > bytes.indexOf('README.txt'));
  bytes.write('GUIDES.txt', last);
  writeFileSync(path, bytes);
  writeFileSync(path + '.sha256', checksum(bytes));
  await assert.rejects(extractPackage(root), /entries|path/);
});

test('packaging and verification CLIs propagate invalid HTML and stale hash failures', t => {
  const { root, path } = fixture(t);
  const run = script => spawnSync(process.execPath, [fileURLToPath(new URL('../../scripts/' + script, import.meta.url))],
    { cwd: root, encoding: 'utf8' });
  writeFileSync(join(root, 'dist/index.html'), build.toString().replace('</body>', '<img src="external.png"></body>'));
  const badPage = run('package-offline.mjs');
  assert.equal(badPage.status, 1);
  assert.match(badPage.stderr, /External resource/);
  assert.equal(existsSync(path), false);
  writeFileSync(path, readFileSync('deliverables/' + name));
  writeFileSync(path + '.sha256', checksum('stale'));
  const stale = run('verify-package.mjs');
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /SHA-256/);
});

test('rejects duplicate central directory names even when JSZip would collapse them', async t => {
  const { extractPackage } = await import('../../scripts/verify-package.mjs');
  const { root, path, files } = fixture(t);
  const zip = new JSZip().file('README.dup', 'hidden');
  for (const [key, value] of Object.entries(files)) zip.file(key, value);
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  for (const at of [bytes.indexOf('README.dup'), bytes.lastIndexOf('README.dup')]) bytes.write('README.txt', at);
  writeFileSync(path, bytes);
  writeFileSync(path + '.sha256', checksum(bytes));
  await assert.rejects(extractPackage(root), /entries/);
});

test('wrong hash, wrong name, broken CRC and truncated archives fail even with a new digest', async t => {
  const { extractPackage } = await import('../../scripts/verify-package.mjs');
  const { root, path, files } = fixture(t);
  const zip = new JSZip();
  for (const [key, value] of Object.entries(files)) zip.file(key, value);
  const bytes = await zip.generateAsync({ type: 'nodebuffer' });
  writeFileSync(path, bytes);
  for (const wrong of [checksum('mismatch'), checksum(bytes).replace(name, 'other.zip')]) {
    writeFileSync(path + '.sha256', wrong);
    await assert.rejects(extractPackage(root), /SHA-256/);
  }
  const start = bytes.indexOf(build);
  assert.ok(start > 0);
  bytes[start + 5] ^= 1;
  writeFileSync(path, bytes);
  writeFileSync(path + '.sha256', checksum(bytes));
  await assert.rejects(extractPackage(root), /CRC32/);
  const partial = bytes.subarray(0, 200);
  writeFileSync(path, partial);
  writeFileSync(path + '.sha256', checksum(partial));
  await assert.rejects(extractPackage(root), /ZIP/);
});
