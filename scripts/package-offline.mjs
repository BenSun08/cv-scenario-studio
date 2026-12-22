import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { verifyResources } from './verify-resources.mjs';

export const archiveName = 'CV-Scenario-Studio-M1.zip';
export const entryName = 'CV-Scenario-Studio.html';
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export const checksumFile = bytes => digest(bytes) + '  ' + archiveName + '\n';

export async function inputs(root) {
  const docs = join(root, 'deliverables', 'm1');
  return {
    [entryName]: await readFile(join(root, 'dist', 'index.html')),
    'README.txt': await readFile(join(docs, 'README.txt')),
    'REHEARSAL.md': await readFile(join(docs, 'REHEARSAL.md')),
  };
}

export async function packageOffline(root = process.cwd()) {
  const files = await inputs(root);
  verifyResources(files[entryName].toString('utf8'));
  const zip = new JSZip();
  for (const [name, bytes] of Object.entries(files)) {
    if (!bytes.length) throw new Error('Empty package input ' + name);
    zip.file(name, bytes, { date: new Date('2026-12-15T00:00:00Z') });
  }
  const bytes = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  const path = join(root, 'deliverables', archiveName);
  await writeFile(path, bytes);
  await writeFile(path + '.sha256', checksumFile(bytes));
  return { path, bytes: bytes.length, sha256: digest(bytes) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await packageOffline());
