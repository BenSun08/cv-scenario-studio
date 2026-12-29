import { invoke } from '@tauri-apps/api/core';
import { decodeProject, digest, encodeProject, example, record, sameBytes, type Candidate, type Project, type Reasons, type Receipt } from '@cv/project';
import { desktop } from './native';

const key = () => window.__CV_EDITOR_KEY__;
// Tauri and the embedded player both send padded, standard Base64.
// Avoid an intermediate array of numbers for every byte of a large order.
export function binary(data: string) {
  const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  if (data.length % 4 || data.indexOf('=') !== (padding ? data.length-padding : -1))
    throw Error('无效的工程传输数据');
  const typed = Uint8Array as typeof Uint8Array & { fromBase64?: (text: string) => Uint8Array };
  const size = data.length / 4 * 3 - padding;
  if (typed.fromBase64) {
    const result = typed.fromBase64(data);
    if (result.length !== size) throw Error('工程传输长度不符');
    return result;
  }
  const result = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < data.length; i += 32768) {
    const part = atob(data.slice(i, i + 32768));
    for (let n = 0; n < part.length; n++) result[at++] = part.charCodeAt(n);
  }
  if (at !== size) throw Error('工程传输长度不符');
  return result;
}

export function base64(data: Uint8Array) {
  const typed = data as Uint8Array & { toBase64?: () => string };
  if (typed.toBase64) return typed.toBase64();
  // A multiple of three leaves padding only on the last chunk.
  const parts = [];
  for (let i = 0; i < data.length; i += 6144)
    parts.push(btoa(Reflect.apply(String.fromCharCode, undefined, data.subarray(i, i + 6144))));
  return parts.join('');
}
export const projectName = 'DEMO-ARCH-001.cvproj';

export function download(name: string, contents: Uint8Array, type: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([new Uint8Array(contents)], { type }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function localRecord(id: string, data: Uint8Array) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('cv-studio-m2', 1);
    let finished = false;
    let transaction: IDBTransaction | undefined;
    const timer = window.setTimeout(() => finish('本地记录写入超时，未下载文件'), 15000);
    function finish(message?: string) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (message) {
        try { transaction?.abort(); } catch { /* already finished */ }
        reject(new Error(message));
      } else resolve();
    }
    request.onupgradeneeded = () => {
      if (finished) request.transaction?.abort();
      else request.result.createObjectStore('rehearsals');
    };
    request.onerror = () => finish('无法建立本地记录');
    request.onblocked = () => finish('本地记录被占用');
    request.onsuccess = () => {
      const db = request.result;
      try {
        if (finished) return;
        transaction = db.transaction('rehearsals', 'readwrite');
        transaction.onabort = () => finish('记录写入失败，未下载文件');
        transaction.oncomplete = () => finish();
        const store = transaction.objectStore('rehearsals');
        store.add(data, id);
        const read = store.get(id);
        read.onsuccess = () => {
          if (!(read.result instanceof Uint8Array) || !sameBytes(read.result, data)) finish('本地记录回读失败');
        };
      } catch {
        // A pre-existing database may have an incompatible store or key path.
        // Keep it intact and leave the editor usable.
        finish('无法写入本地记录，请使用新的浏览器配置或桌面工作区。');
      } finally {
        // Existing transactions can finish, but no new ones may start.
        db.close();
      }
    };
  });
}

export async function writeExport(project: Project, candidate: Candidate, receipt: Receipt, session: string,
  reasons: Reasons, current: () => boolean) {
  const { data, hash, evidence } = await record(project, candidate, receipt, session, reasons);
  if (!current()) throw new Error('预览会话已失效');
  if (desktop) {
    const path = await invoke<string>('write_export', {
      key: key(), html: candidate.html, digest: candidate.challenge.digest,
      archive: [candidate.source, hash, base64(data)],
    });
    return '已保存并回读 ' + path;
  }
  await localRecord(evidence.delivery, data);
  if (!current()) throw new Error('预览会话已失效');
  download(evidence.target, new TextEncoder().encode(candidate.html), 'text/html');
  return '已发起下载 ' + evidence.target;
}

// The rehearsal editor handles just the named demo, preserving non-edited
// fields. A different but schema-valid project must never replace this one.
function supported(project: Project) {
  const { order } = project;
  const target = order.doors[1];
  const flow = order.flows.find(f => f.id === project.selected[0]);
  if (order.id !== 'DEMO-ARCH-001' || project.projectId !== 'M2-EXAMPLE' || order.layout !== 'solo-3' ||
      target?.id !== 'D2' || !target.outsideMs || target.outsideMs % 1000 !== 0 || !target.insideMs ||
      project.selected.length !== 1 || flow?.id !== 'flow-out' || flow.doorId !== target.id || flow.buttonId !== 'outside' ||
      !order.rules.some(r => r.buttonId === 'outside' && r.action === 'outside'))
    throw new Error('仅支持 DEMO-ARCH-001 实验工程');
  return project;
}

async function check(bytes: Uint8Array, expected: Uint8Array) {
  if (!sameBytes(bytes, expected)) throw new Error('回读不一致，请保留原件');
  return supported(await decodeProject(bytes));
}

export class Workspace {
  private cached: Uint8Array | undefined;
  private lastRead: string | null = null;
  private initialized = false;

  async open() {
    const contents = desktop
      ? await invoke<string | null>('read_project', { key: key() }).then(value => value === null ? null : binary(value))
      : this.cached;
    if (!contents) {
      if (this.initialized) throw new Error('原件已移动，请确认工作区');
      return this.save(example(), true);
    }
    const project = supported(await decodeProject(contents));
    this.lastRead = await digest(contents);
    this.initialized = true;
    return project;
  }

  async importFile(file: File) {
    if (desktop || file.size > 2 * 1024 * 1024) throw new Error('仅支持不超过 2 MiB 的浏览器工程副本');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const project = supported(await decodeProject(bytes));
    this.cached = bytes;
    this.initialized = true;
    return project;
  }

  async save(project: Project, initial = false) {
    const bytes = await encodeProject(supported(project));
    let verified: Project;
    if (desktop) {
      const [ticket, payload] = await invoke<[string, string]>('stage_project', {
        key: key(), payload: base64(bytes), baseline: this.lastRead,
      });
      await check(binary(payload), bytes);
      const final = await invoke<string>('commit_project', { key: key(), ticket });
      verified = await check(binary(final), bytes);
    } else {
      verified = await check(bytes.slice(), bytes);
      if (!initial) download(projectName, bytes, 'application/octet-stream');
      this.cached = bytes;
    }
    this.initialized = true;
    this.lastRead = await digest(bytes);
    return verified;
  }
}
