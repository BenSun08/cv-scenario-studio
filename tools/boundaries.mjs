import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseSync } from 'rolldown/utils';

const react = ['react', 'react-dom/client', 'react/jsx-runtime'];
const allowed = {
  core: ['zod'],
  scenario: ['@cv/core'],
  visuals: ['@cv/core', 'three', ...react],
  project: ['@cv/core', '@cv/scenario', 'zod', 'jszip'],
  player: ['@cv/core', '@cv/scenario', '@cv/visuals', ...react],
  studio: ['@cv/core', '@cv/scenario', '@cv/visuals', '@cv/project', '@tauri-apps/api/core', ...react],
};
const environment = new Set([
  'window', 'document', 'globalThis', 'global', 'process', 'navigator', 'location',
  'localStorage', 'sessionStorage', 'WebSocket', 'fetch', 'performance', 'Date',
  'setTimeout', 'setInterval', 'requestAnimationFrame', 'crypto', 'require',
]);

export function inspectSource(file, source) {
  const unit = file.split('/')[1];
  const pure = unit === 'core' || unit === 'scenario';
  const root = file.split('/').slice(0, 3).join('/') + '/';
  const result = parseSync(file, source);
  if (result.errors.length) throw new Error(file + ': ' + result.errors[0].message);

  function reject(node, target) {
    const line = source.slice(0, node.start).split('\n').length;
    throw new Error(file + ':' + line + ' -> ' + target + ' is outside ' + unit);
  }
  function checkImport(node, target) {
    if (typeof target !== 'string') reject(node, 'dynamic import');
    if (!target.startsWith('.')) {
      if (!allowed[unit].includes(target)) reject(node, target);
      return;
    }
    const local = posix.join(posix.dirname(file), target);
    if (target.includes('\\') || !local.startsWith(root)) reject(node, target);
    if (unit === 'scenario' && /^packages\/scenario\/src\/record(?:[./]|$)/.test(local))
      reject(node, target);
  }
  function visit(node) {
    if (node === null || typeof node !== 'object') return;
    if (node.type === 'Identifier' && pure && environment.has(node.name)) reject(node, node.name);
    if (node.type === 'Identifier' && ['eval', 'Function', 'require'].includes(node.name))
      reject(node, node.name);
    if (node.type === 'ImportExpression' || node.type === 'ImportDeclaration' ||
        (node.type?.startsWith('Export') && node.source))
      checkImport(node, node.source.value);
    if (node.type === 'TSImportEqualsDeclaration') reject(node, 'import equals');
    for (const child of Object.values(node)) visit(child);
  }
  visit(result.program);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  let count = 0;
  for (const unit of Object.keys(allowed)) {
    const dir = (['studio', 'player'].includes(unit) ? 'apps/' : 'packages/') + unit + '/src';
    for (const relative of readdirSync(dir, {recursive: true})) {
      const file = posix.join(dir, relative.replaceAll('\\', '/'));
      if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
      inspectSource(file, readFileSync(file, 'utf8'));
      count++;
    }
  }
  console.log('Checked ' + count + ' modules across six workspaces');
}
