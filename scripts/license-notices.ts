import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type LockEntry = { version: string; link?: boolean; dev?: boolean; optional?: boolean; license: string };

// Retain the license text for the application and the runtime dependency tree
// even when the minifier removes source comments. No network access at build time.
export function licenseNotices() {
  const lock: { packages: Record<string, LockEntry> } = JSON.parse(readFileSync('package-lock.json', 'utf8'));
  const blocks = ['CV Scenario Studio · M1 Customer Demo\n' + readFileSync('LICENSE', 'utf8')];
  for (const [path, info] of Object.entries(lock.packages)) {
    // Local workspace records and symlinks describe the separate Studio targets.
    if (!path.startsWith('node_modules/') || info.link || info.dev || info.optional || path.includes('/@types/') || path.endsWith('/csstype')) continue;
    const name = path.split('node_modules/').at(-1);
    // Fiber's npm archive omits the upstream LICENSE. Keep the versioned copy local.
    const source = name === '@react-three/fiber'
      ? 'docs/licenses/react-three-fiber-' + info.version + '.txt'
      : join(path, 'LICENSE');
    blocks.push(name + '@' + info.version + ' · ' + info.license + '\n' + readFileSync(source, 'utf8'));
  }
  const text = blocks.join('\n').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return '<template id="license-notices"><pre>' + text + '</pre></template>';
}
