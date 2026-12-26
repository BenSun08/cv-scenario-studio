import JSZip from 'jszip';
import { z } from 'zod';
import { parseProject, type Project } from './project';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const maxBytes = 2 * 1024 * 1024;
const names = ['manifest.json', 'project.json'] as const;
type Format = 1 | 2;

export async function digest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

export function sameBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((value, i) => value === b[i]);
}

// Experimental S2 profile. Exactly two uncompressed files with no optional
// headers. Never hand untrusted bytes to a decompressor or extract to disk.
async function pack(manifest: Uint8Array, project: Uint8Array) {
  const zip = new JSZip();
  const options = { date: new Date('2026-01-01T00:00:00Z') };
  zip.file(names[0], manifest, options);
  zip.file(names[1], project, options);
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE', platform: 'DOS' });
}

async function unpack(input: Uint8Array) {
  if (input.byteLength > maxBytes) throw new Error('Project exceeds 2 MiB');
  const bytes = new Uint8Array(input);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  function take(name: string, limit: number) {
    if (offset + 30 > bytes.length || view.getUint32(offset, true) !== 0x04034b50 ||
        view.getUint32(offset + 6, true) !== 0 || view.getUint16(offset + 28, true) !== 0)
      throw new Error('Invalid ZIP entry flags / compression');
    const size = view.getUint32(offset + 18, true);
    const length = view.getUint16(offset + 26, true);
    if (size > limit || size !== view.getUint32(offset + 22, true) || length !== name.length ||
        offset + 30 + length + size > bytes.length) throw new Error('Invalid ZIP size');
    offset += 30;
    if (decoder.decode(bytes.subarray(offset, offset + length)) !== name) throw new Error('Invalid ZIP path');
    offset += length + size;
    return bytes.subarray(offset - size, offset);
  }
  const manifest = take(names[0], 8192);
  const project = take(names[1], maxBytes);
  // Rebuilding also validates CRCs, central directory, attributes, count,
  // offsets, names and EOF, including aliases, duplicates and links.
  if (!sameBytes(await pack(manifest, project), bytes)) throw new Error('Invalid ZIP manifest or directory');
  return { manifest: decoder.decode(manifest), project };
}

async function manifest(data: Project, format: Format, project: Uint8Array) {
  return JSON.stringify({
    format, minReader: format, projectId: data.projectId, orderId: data.order.id,
    revision: data.revision, parent: data.parent, capabilities: data.capabilities,
    engine: data.order.engine, resources: data.resources,
    files: [{ path: names[1], size: project.length, sha256: await digest(project) }],
  });
}

export async function encodeProject(input: Project, format: Format = 2) {
  const data = parseProject(input);
  const payload = format === 2 ? data : {
    ...data, order: { ...data.order, doors: data.order.doors.map(({ outsideMs, ...rest }) =>
      ({ ...rest, outsideSeconds: outsideMs === null ? null : outsideMs / 1000 })) },
  };
  const project = encoder.encode(JSON.stringify(payload));
  const packed = await pack(encoder.encode(await manifest(data, format, project)), project);
  if (packed.length > maxBytes) throw new Error('Project exceeds 2 MiB');
  return packed;
}

function decodeLegacy(input: unknown) {
  const record = z.record(z.string(), z.unknown());
  const data = record.parse(input);
  const order = record.parse(data.order);
  const doors = z.array(record).max(4).parse(order.doors).map(({ outsideSeconds, ...rest }) => {
    if ('outsideMs' in rest) throw new Error('Mixed format fields');
    const seconds = z.number().positive().max(60).nullable().parse(outsideSeconds);
    const value = seconds === null ? null : Math.round(seconds * 1000);
    if (value !== null && value / 1000 !== seconds) throw new Error('Invalid legacy delay precision');
    return { ...rest, outsideMs: value };
  });
  return { ...data, order: { ...order, doors } };
}

export async function decodeProject(input: Uint8Array, format: Format = 2) {
  const { manifest: header, project } = await unpack(input);
  if (JSON.parse(header)?.format !== format) throw new Error('Unsupported project format, migrate a copy');
  const text = decoder.decode(project);
  const raw: unknown = JSON.parse(text);
  if (JSON.stringify(raw) !== text) throw new Error('Non-canonical JSON');
  const data = parseProject(format === 1 ? decodeLegacy(raw) : raw);
  if (header !== await manifest(data, format, project)) throw new Error('Invalid project manifest or digest');
  return data;
}

export async function migrateCopy(old: Uint8Array, readBack = async (bytes: Uint8Array) => bytes) {
  const data = await decodeProject(old, 1);
  const next = await encodeProject(data);
  const copy = await readBack(next.slice());
  if (!sameBytes(copy, next) || JSON.stringify(await decodeProject(copy)) !== JSON.stringify(data))
    throw new Error('Migration changed project data');
  return copy;
}
