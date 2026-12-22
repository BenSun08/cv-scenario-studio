import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import { archiveName, checksumFile, digest, entryName, inputs } from './package-offline.mjs';
import { verifyResources } from './verify-resources.mjs';

// Some extractors use the central directory, while JSZip reports local names.
// Check both for this small, single-disk ZIP before trusting either listing.
function verifyHeaders(bytes, end, expected) {
  const remaining = new Set(expected);
  const directory = bytes.readUInt32LE(end + 16);
  let cursor = directory;
  let nextFile = 0;
  if (cursor + bytes.readUInt32LE(end + 12) !== end) throw new Error('Invalid ZIP directory size');
  for (let i = 0; i < expected.length; i++) {
    if (cursor + 46 > end || bytes.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Invalid ZIP entries');
    const length = bytes.readUInt16LE(cursor + 28);
    const name = bytes.toString('utf8', cursor + 46, cursor + 46 + length);
    const local = bytes.readUInt32LE(cursor + 42);
    if (!remaining.delete(name) || local + 30 + length > cursor || bytes.readUInt32LE(local) !== 0x04034b50 ||
        bytes.readUInt16LE(local + 26) !== length || bytes.toString('utf8', local + 30, local + 30 + length) !== name) {
      throw new Error('Unexpected ZIP entries or mismatched path');
    }
    // For this writer, both headers have identical version, flags, method,
    // timestamp, CRC, sizes and name length. No extra fields or descriptors.
    if (!bytes.subarray(local + 4, local + 30).equals(bytes.subarray(cursor + 6, cursor + 32)) ||
        bytes.readUInt16LE(local + 6) !== 0 || ![0, 8].includes(bytes.readUInt16LE(local + 8)) ||
        bytes.readUInt16LE(local + 28) !== 0 || bytes.readUInt16LE(cursor + 32) !== 0 ||
        bytes.readUInt16LE(cursor + 34) !== 0 || local !== nextFile) {
      throw new Error('Inconsistent or unsupported ZIP header for ' + name);
    }
    nextFile = local + 30 + length + bytes.readUInt32LE(local + 18);
    cursor += 46 + length;
  }
  if (nextFile !== directory || cursor !== end) throw new Error('Unexpected ZIP entries');
}

async function readArchive(root, expected) {
  const path = join(root, 'deliverables', archiveName);
  const bytes = await readFile(path);
  if (await readFile(path + '.sha256', 'utf8') !== checksumFile(bytes)) throw new Error('SHA-256 or archive name mismatch');

  // This writer emits one disk, no comment and no ZIP64. JSZip alone would
  // silently collapse duplicate names, so also check both directory counts.
  const end = bytes.length - 22;
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50 || bytes.readUInt16LE(end + 20) !== 0) {
    throw new Error('Invalid ZIP end record');
  }
  if (bytes.readUInt32LE(end + 4) !== 0 || bytes.readUInt16LE(end + 8) !== expected.length ||
      bytes.readUInt16LE(end + 10) !== expected.length) throw new Error('Unexpected ZIP entries');
  verifyHeaders(bytes, end, expected);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  if (Object.keys(zip.files).length !== expected.length || expected.some(name => !zip.file(name))) {
    throw new Error('Unexpected ZIP entries');
  }
  for (const name of expected) {
    if (zip.file(name).unsafeOriginalName !== name) throw new Error('Unexpected ZIP path for ' + name);
  }
  return { zip, sha256: digest(bytes), size: bytes.length };
}

// Extraction always targets a new private directory with known filenames.
// The successful caller owns it until the browser has closed.
export async function extractPackage(root = process.cwd()) {
  const files = await inputs(root);
  const { zip, sha256, size } = await readArchive(root, Object.keys(files));
  const directory = await mkdtemp(join(tmpdir(), 'CV Scenario Studio 离线演示-'));
  try {
    for (const [name, bytes] of Object.entries(files)) {
      const path = join(directory, name);
      await writeFile(path, await zip.file(name).async('nodebuffer'), { flag: 'wx' });
      const extracted = await readFile(path);
      if (!extracted.length || !extracted.equals(bytes)) throw new Error('Content mismatch for ' + name);
      if (name === entryName) verifyResources(extracted.toString('utf8'));
    }
    return { directory, sha256, size, entries: Object.keys(files) };
  } catch (error) {
    await rm(directory, { recursive: true });
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { directory, ...verified } = await extractPackage();
  await rm(directory, { recursive: true });
  console.log('Verified CRC, SHA-256, names, extracted bytes and embedded resources', verified);
}
