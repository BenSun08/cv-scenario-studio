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
    entry('geometry-body', 'geometry', 'tools/fleet-3.1/body.ts.txt'),
    ...['vehicle', 'shell'].map(name => entry('geometry-' + name, 'geometry', 'packages/visuals/src/' + name + '.ts')),
    entry('geometry-render', 'geometry', 'tools/fleet-3.1/render.ts.txt'),
    entry('flat-views', 'geometry', 'tools/fleet-3.1/Flat.tsx.txt'),
    entry('phrases', 'phrases', 'apps/player/src/customer/messages.ts'),
    entry('notices', 'notices', 'LICENSE'),
  ];
}

// Fleet 3.1 source references remain byte-for-byte pinned. An order using
// explicit panel travel additionally requires this exact rendering extension.
export function studioResources(root = process.cwd()): ResourceReference[] {
  const bytes = Buffer.concat(['body.ts','Flat.tsx','render.ts'].map(name =>
    Buffer.from(readFileSync(resolve(root, 'packages/visuals/src', name), 'utf8').replace(/\r\n/g, '\n'))));
  const faces = Buffer.concat(['DeviceFace.tsx','passenger.css'].map(name =>
    Buffer.from(readFileSync(resolve(root, 'packages/visuals/src', name), 'utf8').replace(/\r\n/g, '\n'))));
  return [...sampleResources(root), { id: 'extension-panels-4', type: 'geometry', version,
    bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') },
    { id: 'extension-device-faces-1', type: 'geometry', version, bytes: faces.length,
      sha256: createHash('sha256').update(faces).digest('hex') }];
}
