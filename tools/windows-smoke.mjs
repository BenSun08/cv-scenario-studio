import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { verifyDelivery } from './windows-delivery.mjs';
import { verifiedFiles, executable, sha } from './portable.mjs';

assert.equal(process.platform, 'win32');
const base = mkdtempSync(join(tmpdir(), '离线验证 '));
const root = join(base, '程序');
const workspace = join(base, '工程资料');
const program = join(root, executable);
const files = await verifiedFiles();
mkdirSync(root);
for (const [name, bytes] of files) writeFileSync(join(root, name), bytes, { flag: 'wx' });

const probe = env => spawnSync(program, ['--check-runtime'], { cwd: root, env, timeout: 15000 }).status;
assert.equal(probe(process.env), 0, 'WebView2 preflight failed');
assert.equal(probe({ ...process.env, WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: join(base, 'missing') }), 2,
  'missing runtime was not rejected');

async function trial(dir, userDir, mode, runtime) {
  const profile = mkdtempSync(join(tmpdir(), 'cv-profile-'));
  const start = Date.now();
  const child = spawn(join(dir, executable), ['--workspace', userDir], {
    cwd: dir, stdio: 'inherit',
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--disable-background-networking --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=tauri.localhost;ipc.localhost',
      ...(runtime ? { WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: runtime } : {}),
    },
  });
  const exit = once(child, 'exit');
  try {
    const log = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', 'tools/window.ps1',
      '-AppId', String(child.pid), '-Workspace', userDir, '-Mode', mode, ...(runtime ? ['-Runtime', runtime] : [])],
    { timeout: 100000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
    console.log(log);
    const elapsed = Number(log.match(/Usable controls observed at epoch ms (\d+)/)?.[1]) - start;
    assert.ok(elapsed > 0, 'Missing startup timing');
    assert.equal(readFileSync(join(userDir, '中文路径验证.txt'), 'utf8'), 'DEMO-ARCH-001 · 车外延时 5 秒');
    return elapsed;
  } finally {
    if (child.exitCode === null) child.kill();
    await exit;
  }
}

const sid = execFileSync('powershell.exe', ['-NoProfile', '-Command',
  '[Security.Principal.WindowsIdentity]::GetCurrent().User.Value'], { encoding: 'utf8' }).trim();
const acl = (...args) => execFileSync('icacls.exe', [root, ...args], { stdio: 'pipe' });
// Limit only this new, throwaway extraction. Leave the account and system policy untouched.
// GENERIC_WRITE also denies SYNCHRONIZE, which prevents execution. Deny the
// specific write, metadata and delete rights, leaving read and execute available.
acl('/deny', '*' + sid + ':(OI)(CI)(WD,AD,WEA,WA,DC,DE)');
try {
  assert.throws(() => writeFileSync(join(root, 'write-test'), ''), /EPERM|EACCES/);
  assert.equal(probe(process.env), 0, 'program must remain executable in a read-only directory');
  assert.equal(sha(readFileSync(program)), sha(files.get(executable)));
  const elapsed = await trial(root, workspace, 'edit');
  console.log('M2 first extraction launch incl. harness attachment (ms)', elapsed);
  const before = readFileSync('tests/fixtures/m2/demo-v2-5s.cvproj');
  const after = readFileSync('tests/fixtures/m2/demo-v2-3s.cvproj');
  const name = 'DEMO-ARCH-001.cvproj';
  assert.deepEqual(readFileSync(join(workspace, name)), after);
  assert.deepEqual(readFileSync(join(workspace, '备份-' + sha(before) + '.cvproj')), before);
  const second = join(base, '另一工作区');
  mkdirSync(second);
  cpSync(join(workspace, name), join(second, name));
  await trial(root, second, 'reopen');
  assert.deepEqual(readFileSync(join(second, name)), after);
  console.log('Confirmed exact project and recovery copy, restart and workspace change', sha(after));
  await verifyDelivery(second, after);
  // Trial a private, pinned folder inside this disposable runner only. This
  // is a loading/ACL test, not permission to redistribute the installed runtime.
  const installed = join(process.env['ProgramFiles(x86)'], 'Microsoft', 'EdgeWebView', 'Application');
  const version = readdirSync(installed).find(v => existsSync(join(installed, v, 'msedgewebview2.exe')));
  assert.ok(version, 'Need an installed WebView2 folder for the alternate runtime probe');
  const alternate = realpathSync.native(mkdtempSync(join(tmpdir(), 'cv-runtime-')));
  // Apply the inheritable sandbox read rights before copying. This avoids
  // walking the runtime's nested installation paths with the ACL tool.
  for (const appSid of ['S-1-15-2-1', 'S-1-15-2-2']) {
    execFileSync('icacls.exe', [alternate, '/grant', '*' + appSid + ':(OI)(CI)RX'], { stdio: 'inherit' });
  }
  cpSync(join(installed, version), alternate, { recursive: true });
  assert.equal(probe({ ...process.env, WEBVIEW2_BROWSER_EXECUTABLE_FOLDER: alternate }), 0);
  await trial(root, join(base, '独立运行时工程'), 'baseline', alternate);
  console.log('Confirmed WebView2 child loaded from the private copy', version);
  assert.deepEqual(readdirSync(root).sort(), [...files.keys()].sort());
  for (const [name, bytes] of files) assert.equal(sha(readFileSync(join(root, name))), sha(bytes));
} finally {
  acl('/remove:d', '*' + sid);
}
