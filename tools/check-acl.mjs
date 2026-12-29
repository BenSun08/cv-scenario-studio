import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const read = p => JSON.parse(readFileSync('apps/studio/src-tauri/' + p, 'utf8'));
const config = read('tauri.conf.json').app;
assert.deepEqual(config.security.capabilities, ['editor-only']);
assert.equal(config.security.dangerousDisableAssetCspModification, undefined);
assert.doesNotMatch(config.security.csp, /unsafe-|\*/);
assert.match(config.security.csp, /script-src 'self';/);
assert.match(config.security.csp, /style-src 'self';/);
const hash = value => 'sha256-' + createHash('sha256').update(value).digest('base64');
for (const app of ['studio', 'player']) {
  assert.doesNotMatch(readFileSync('apps/' + app + '/dist/index.html', 'utf8'), /\r\n/, app + ' output must use LF');
}
const template = readFileSync('apps/player/dist/template.html', 'utf8');
const customer = readFileSync('apps/player/dist/customer/template.html', 'utf8');
assert.ok(readFileSync('apps/studio/dist/index.html','utf8').includes(Buffer.from(customer).toString('base64')));
const guest = readFileSync('tools/guest-check.js', 'utf8').replace(/\r\n/g, '\n');
const allowlist = [
  hash(template.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]),
  hash(template.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1]),
  hash(guest),
  hash(customer.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]),
  hash(customer.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1]),
];
assert.deepEqual(readFileSync('apps/studio/dist/preview-csp.txt', 'utf8').split('\n'), allowlist);
const grants = read('gen/schemas/capabilities.json');
assert.deepEqual(Object.keys(grants), ['editor-only']);
const grant = grants['editor-only'];
assert.deepEqual(grant.webviews, ['studio']);
assert.equal(grant.local, true);
assert.equal(grant.remote, undefined);
assert.ok(!grant.windows?.length);
const commands = ['commit_project', 'order_library', 'probe_workspace', 'read_project', 'stage_project', 'write_export'];
const allow = command => 'allow-' + command.replaceAll('_', '-');
assert.deepEqual(grant.permissions.toSorted(), commands.map(allow));
const permissions = read('gen/schemas/acl-manifests.json')['__app-acl__'].permissions;
for (const command of commands) assert.deepEqual(permissions[allow(command)].commands.allow, [command]);
console.log('Compiled capabilities restrict workspace access to the local editor');
