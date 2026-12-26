import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => JSON.parse(readFileSync('apps/studio/src-tauri/' + p, 'utf8'));
const config = read('tauri.conf.json').app;
assert.deepEqual(config.security.capabilities, ['editor-only']);
const grants = read('gen/schemas/capabilities.json');
assert.deepEqual(Object.keys(grants), ['editor-only']);
const grant = grants['editor-only'];
assert.deepEqual(grant.webviews, ['studio']);
assert.equal(grant.local, true);
assert.equal(grant.remote, undefined);
assert.ok(!grant.windows?.length);
const commands = ['commit_project', 'probe_workspace', 'read_project', 'stage_project', 'write_export'];
const allow = command => 'allow-' + command.replaceAll('_', '-');
assert.deepEqual(grant.permissions.toSorted(), commands.map(allow));
const permissions = read('gen/schemas/acl-manifests.json')['__app-acl__'].permissions;
for (const command of commands) assert.deepEqual(permissions[allow(command)].commands.allow, [command]);
console.log('Compiled capabilities restrict workspace access to the local editor');
