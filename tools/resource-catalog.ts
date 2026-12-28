import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ResourceReference } from '../packages/project/src/exchange-contract.ts';

const version = 'fleet3.1';

// Digests describe pinned built-ins, including the actual PCM file. Only
// data references are put in a project. None of this code enters its ZIP.
export function sampleResources(root = process.cwd()): ResourceReference[] {
  const entry = (id: string, type: ResourceReference['type'], path: string): ResourceReference => {
    const data = type === 'audio' ? readFileSync(resolve(root, path)) : Buffer.from(readFileSync(resolve(root, path), 'utf8').replace(/\r\n/g, '\n'));
    return { id, type, version, bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') };
  };
  return [
    entry('tone-1', 'audio', 'src/assets/buzzer.wav'),
    ...['body', 'vehicle', 'shell', 'render'].map(name => entry('geometry-' + name, 'geometry', 'packages/visuals/src/' + name + '.ts')),
    entry('flat-views', 'geometry', 'packages/visuals/src/Flat.tsx'),
    entry('phrases', 'phrases', 'apps/player/src/customer/messages.ts'),
    entry('notices', 'notices', 'LICENSE'),
  ];
}
