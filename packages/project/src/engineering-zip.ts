import JSZip from 'jszip';
import { digest, sameBytes } from './container';

export const maxEngineeringBytes = 128 * 1024 ** 2;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const members = {
  order: 'order.json', vehicle: 'vehicle.json', devices: 'devices.json', rules: 'rules.json',
  scenarios: 'scenarios.json', translations: 'translations.json', verification: 'verification.json',
  sources: 'sources.json', assets: 'assets/references.json', studio: 'studio.json',
};
const manifest = 'manifest.json';
const names = new Set([manifest, ...Object.values(members)]);
const paths = Object.entries(members);
const limits = (name: string) => name === manifest ? 65536 : 64 * 1024 ** 2;
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ (i >>> 1) : i >>> 1;
  return i >>> 0;
});
function crc(data: Uint8Array) {
  let n = -1;
  for (let i = 0; i < data.length; i++) n = table[(n ^ data[i]!) & 255]! ^ (n >>> 8);
  return (n ^ -1) >>> 0;
}

function assert(ok: unknown, at: string): asserts ok {
  if (!ok) throw new Error('工程容器校验失败 · ' + at);
}
type Entry = { path: string; data: Uint8Array; method: number; size: number; crc32: number };

// A closed ZIP profile. Validate the complete directory against contiguous
// local headers before allocating output. Never extract paths onto disk.
function directory(bytes: Uint8Array) {
  const end = bytes.byteLength - 22;
  assert(end >= 0 && bytes.length <= maxEngineeringBytes, '文件大小');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (n: number) => view.getUint16(n, true);
  const u32 = (n: number) => view.getUint32(n, true);
  assert(u32(end) === 0x06054b50 && u32(end + 4) === 0 && u16(end + 20) === 0, 'ZIP');
  const count = u16(end + 10);
  assert(count === u16(end + 8) && (count === 10 || count === 11), '文件数量');
  const start = u32(end + 16);
  assert(start + u32(end + 12) === end, '目录长度');
  let offset = 0, cursor = start, total = 0;
  const entries = new Map<string, Entry>();
  for (let i = 0; i < count; i++) {
    assert(cursor + 46 <= end && u32(cursor) === 0x02014b50 && u32(cursor + 42) === offset, '目录偏移');
    const length = u16(cursor + 28);
    const next = cursor + 46 + length;
    assert(next <= end && length > 0 && length < 64 && u32(cursor + 30) === 0 &&
      u32(cursor + 34) === 0 && u32(cursor + 38) === 0, '附加字段或链接');
    const path = decoder.decode(bytes.subarray(cursor + 46, next));
    assert(names.has(path) && !entries.has(path), '文件名或重复路径');
    const method = u16(cursor + 10);
    const stored = u32(cursor + 20), size = u32(cursor + 24);
    total += size;
    assert(u16(cursor + 8) === 0 && (method === 8 || method === 0 && stored === size) &&
      stored > 0 && size > 0 && size <= limits(path) && total <= maxEngineeringBytes, path);
    const data = offset + 30 + length;
    assert(data + stored <= start && u32(offset) === 0x04034b50 && u16(offset + 28) === 0 &&
      sameBytes(bytes.subarray(offset + 4, offset + 28), bytes.subarray(cursor + 6, cursor + 30)) &&
      sameBytes(bytes.subarray(offset + 30, data), bytes.subarray(cursor + 46, next)), path);
    entries.set(path, { path, data: bytes.subarray(data, data + stored), method, size, crc32: u32(cursor + 16) });
    cursor = next;
    offset = data + stored;
  }
  assert(cursor === end && offset === start && entries.has(manifest), '目录边界');
  return entries;
}

async function inflate(entry: Entry) {
  const { data, size, path } = entry;
  if (entry.method === 0) return data;
  const reader = new Blob([new Uint8Array(data)]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const out = new Uint8Array(size);
  let pos = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      assert(pos + part.value.length <= size, path);
      out.set(part.value, pos);
      pos += part.value.length;
    }
  } finally { await reader.cancel(); }
  assert(pos === size, path);
  return out;
}

export function parseData(bytes: Uint8Array, path: string): unknown {
  const text = decoder.decode(bytes);
  // Both known producers write canonical JSON. This also rejects duplicate
  // keys and lossy numbers before any edited copy can be created.
  try {
    const data: unknown = JSON.parse(text);
    if (JSON.stringify(data) === text || (text.endsWith('\n') && JSON.stringify(data, null, 2) + '\n' === text)) return data;
  } catch { /* identify the member, never echo its contents */ }
  throw Error('JSON 格式不完整或有歧义 · ' + path);
}

function metadata(path: string, bytes: Uint8Array, sha256: string) {
  return { path, bytes: bytes.length, sha256 };
}

export async function readMembers(bytes: Uint8Array) {
  const entries = directory(bytes);
  const get = async (path: string) => {
    const item = entries.get(path);
    assert(item, path);
    const data = await inflate(item);
    assert(crc(data) === item.crc32, path);
    return data;
  };
  const header = parseData(await get(manifest), manifest);
  assert(header && typeof header === 'object' && 'files' in header && Array.isArray(header.files), manifest);
  const { files, ...identity } = header;
  assert(files.length === entries.size - 1, manifest);
  const parts: Record<string, unknown> = { manifest: identity };
  const seen = new Set<string>();
  for (const item of files) {
    const path = item?.path;
    const key = paths.find(([, name]) => name === path)?.[0];
    assert(key && !seen.has(key), manifest);
    assert(entries.has(path) && entries.get(path)?.size === item.bytes, path);
    seen.add(key);
    const data = await get(path);
    assert(Object.keys(item).length === 3 && item.sha256 === await digest(data), path);
    parts[key] = parseData(data, path);
  }
  return parts;
}

export class ProjectSizeError extends Error {}

// The same limits apply to an automatic recovery and to a new filename.
// Report the specific constraint before staging a file in the workspace.
export function checkWriteSize(total: number, path?: string, bytes = 0) {
  if (path && bytes > limits(path)) {
    if (path === members.assets)
      throw new ProjectSizeError('图案与资源数据超过 64 MiB，工程未写入。请撤销最近的图案变更，再导入较小的图案。');
    const cap = path === manifest ? '64 KiB' : '64 MiB';
    throw new ProjectSizeError(path + ' 超过 ' + cap + '，工程未写入。请撤销最近的修改并缩减该项数据。');
  }
  if (total > maxEngineeringBytes)
    throw new ProjectSizeError('工程超过 128 MiB，未写入。请撤销最近的修改并缩减工程数据。');
}

// Predict the exact uncompressed ZIP produced below without copying the
// payload into a second archive. All member paths are ASCII. STORE writes
// a 30-byte local header and 46-byte directory record, each with the name.
export function encodedSize(parts:{manifest:object}) {
  const files=[];
  let total=22;
  function member(name:string,data:unknown) {
    const bytes=encoder.encode(JSON.stringify(data));
    total+=bytes.byteLength+76+2*name.length;
    checkWriteSize(total,name,bytes.byteLength);
    return bytes;
  }
  for(const [key,path] of paths)
    files.push(metadata(path,member(path,Reflect.get(parts,key)),'0'.repeat(64)));
  member(manifest,{...parts.manifest,files});
  return total;
}

export async function writeMembers(parts: { manifest: object }) {
  const zip = new JSZip();
  const files = [];
  let total = 0;
  const options = { createFolders: false, date: new Date('2000-01-01T00:00:00Z') };
  for (const [key, path] of paths) {
    const bytes = encoder.encode(JSON.stringify(Reflect.get(parts, key)));
    total += bytes.length;
    checkWriteSize(total, path, bytes.length);
    zip.file(path, bytes, options);
    files.push(metadata(path, bytes, await digest(bytes)));
  }
  const index = encoder.encode(JSON.stringify({ ...parts.manifest, files }));
  checkWriteSize(total + index.length, manifest, index.length);
  zip.file(manifest, index, options);
  const out = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' });
  checkWriteSize(out.length);
  return out;
}
