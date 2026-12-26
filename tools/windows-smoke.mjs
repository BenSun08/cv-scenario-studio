import { chromium } from '@playwright/test';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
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

async function trial(dir, userDir, extra = {}) {
  const listener = createServer();
  listener.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const start = performance.now();
  const child = spawn(join(dir, executable), ['--workspace', userDir], {
    cwd: dir, stdio: 'inherit',
    env: {
      ...process.env, ...extra,
      WEBVIEW2_USER_DATA_FOLDER: mkdtempSync(join(tmpdir(), 'cv-profile-')),
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=' + port +
        ' --remote-debugging-address=127.0.0.1 --disable-background-networking --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=tauri.localhost;ipc.localhost',
    },
  });
  const exit = once(child, 'exit');
  let browser, lastError;
  try {
    while (performance.now() - start < 30000 && child.exitCode === null) {
      try {
        // WebView2 advertises its browser socket at /json/version without the
        // trailing slash used by some CDP clients. Connect to that socket directly.
        const response = await fetch('http://127.0.0.1:' + port + '/json/version', { signal: AbortSignal.timeout(1500) });
        const { webSocketDebuggerUrl } = await response.json();
        const socket = new URL(webSocketDebuggerUrl);
        assert.ok(['127.0.0.1', 'localhost'].includes(socket.hostname) && socket.port === String(port));
        socket.hostname = '127.0.0.1';
        browser = await chromium.connectOverCDP(socket.href, { timeout: 5000 });
        break;
      } catch (error) {
        lastError = error.cause?.code ?? error.message.split('\n')[0];
        await delay(250);
      }
    }
    if (!browser) {
      const details = execFileSync('powershell.exe', ['-NoProfile', '-Command',
        'Get-Process -Id ' + child.pid + ' -ErrorAction SilentlyContinue | Select-Object MainWindowTitle,Responding; ' +
        'Get-CimInstance Win32_Process -Filter "ParentProcessId=' + child.pid + '" | Select-Object Name,ProcessId | Format-List'],
      { encoding: 'utf8' });
      assert.fail('No WebView2 endpoint, exit=' + child.exitCode + ' ' + lastError + ' ' + details.trim());
    }
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? await context.waitForEvent('page', { timeout: 15000 });
    page.on('pageerror', error => console.log('WebView error', error.message));
    page.on('console', msg => { if (msg.type() === 'error') console.log('WebView', msg.text().slice(0, 200)); });
    await page.waitForLoadState('domcontentloaded');
    console.log('WebView startup', await page.evaluate(() => ({
      url: location.origin, text: document.body?.innerText.slice(0, 80),
      ipc: !!window.__TAURI_INTERNALS__, editor: !!window.__CV_EDITOR_KEY__,
    })));
    await page.getByText('DEMO-ARCH-001', { exact: true }).first().waitFor({ timeout: 15000 });
    const button = page.getByRole('button', { name: '检查工作区' });
    await button.waitFor({ timeout: 10000 });
    const elapsed = performance.now() - start;
    await button.click();
    await page.getByText(/中文路径验证\.txt/).first().waitFor({ timeout: 10000 });
    assert.equal(readFileSync(join(userDir, '中文路径验证.txt'), 'utf8'), 'DEMO-ARCH-001 · 车外延时 5 秒');
    await assert.rejects(page.evaluate(() => window.__TAURI_INTERNALS__.invoke('probe_workspace', { key: 'invalid' })));
    console.log('WebView2', browser.version(), 'ready in', Math.round(elapsed), 'ms, workspace verified');
    return elapsed;
  } finally {
    await browser?.close();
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
  const elapsed = await trial(root, workspace);
  console.log('M2 first extraction launch incl. harness attachment (ms)', elapsed);
  assert.deepEqual(readdirSync(root).sort(), [...files.keys()].sort());
  for (const [name, bytes] of files) assert.equal(sha(readFileSync(join(root, name))), sha(bytes));
} finally {
  acl('/remove:d', '*' + sid);
}
