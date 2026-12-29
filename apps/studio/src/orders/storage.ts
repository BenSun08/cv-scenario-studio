import { invoke } from '@tauri-apps/api/core';
import {
  digest, encodeEngineering, maxEngineeringBytes, openEngineering, sameBytes,
  type EngineeringFile, type ResourceReference,
} from '@cv/project';
import { desktop } from '../native';
import { base64, binary, download } from '../workspace';
import { type Destination, type WriteOrder } from './draft';

declare const __CV_STANDARD_RESOURCES__: ResourceReference[];
export const resources = __CV_STANDARD_RESOURCES__;

export type Area = Destination | 'backups' | 'unfinished' | 'unfinishedRecovery' | 'unfinishedExchange' | 'archive';
export type Entry = { area: Area; name: string; modified: number; bytes: number; blocked: boolean };
export type Folder = { root: string; id: string; settings: { archive: string; exports: string; version: number } };
export type Loaded = { decoded: EngineeringFile; digest: string; entry: Entry };
type Action =
  | { kind: 'describe' | 'choose' }
  | { kind: 'guard'; sequence: number; dirty: boolean; busy: boolean }
  | { kind: 'configure'; exports: string; archive: string }
  | { kind: 'list'; area: Area }
  | { kind: 'read'; area: Area; name: string }
  | { kind: 'stage'; area: Destination; name: string; payload: string; baseline: string | null }
  | { kind: 'commit'; ticket: string };

const call = <T>(session: string, action: Action) =>
  invoke<T>('order_library', { key: window.__CV_EDITOR_KEY__, session, action });
let sequence = Date.now() * 1000;
export const setGuard = (session: string, dirty: boolean, busy: boolean) =>
  call<void>(session, { kind: 'guard', sequence: ++sequence, dirty, busy });
export const folder = (choose = false) => call<Folder | null>('', { kind: choose ? 'choose' : 'describe' });
export const configure = (id: string, exports: string, archive: string) =>
  call<Folder>(id, { kind: 'configure', exports, archive });
export async function entries(id: string, area: Area) {
  const list = await call<Omit<Entry, 'area'>[]>(id, { kind: 'list', area });
  return list.map(e => ({ ...e, area })).sort((a, b) => b.modified - a.modified);
}

export async function readEntry(id: string, entry: Entry) {
  if (entry.blocked) throw Error('拒绝文件名、链接或超限数据');
  const value = await call<string>(id, { kind: 'read', name: entry.name, area: entry.area });
  return binary(value);
}

export async function loadEntry(entry: Entry, bytes: Uint8Array): Promise<Loaded> {
  const decoded = await openEngineering(bytes, resources);
  return { decoded, digest: await digest(bytes), entry };
}

export async function loadFile(file: File) {
  if (!/\.cvproj$/i.test(file.name) || file.size > maxEngineeringBytes) throw Error('请选择不超过 128 MiB 的 .cvproj 工程');
  return loadEntry({ name: file.name, area: 'exchange', bytes: file.size, modified: file.lastModified, blocked: false },
    new Uint8Array(await file.arrayBuffer()));
}

export function writer(session: string): WriteOrder {
  return async (snapshot, original, area) => {
    const bytes = await encodeEngineering(snapshot, resources);
    const verify = async (copy: Uint8Array) => {
      if (!sameBytes(copy, bytes)) throw Error('回读内容与保存快照不符');
      const checked = await openEngineering(copy, resources);
      if (checked.status === 'protected' || checked.project.manifest.snapshot !== snapshot.manifest.snapshot)
        throw Error('回读工程校验未通过');
    };
    const name = original?.name ?? snapshot.order.id + '-' + snapshot.manifest.snapshot + '.cvproj';
    if (desktop) {
      const staged = await call<{ ticket: string; payload: string }>(session, {
        kind: 'stage', area, name, payload: base64(bytes), baseline: original?.digest ?? null,
      });
      await verify(binary(staged.payload));
      const stored = binary(await call<string>(session, { kind: 'commit', ticket: staged.ticket }));
      if (!sameBytes(bytes, stored)) throw Error('写入后文件已变更，请检查备份并另存');
    } else {
      await verify(bytes);
      download(snapshot.order.id + '-' + snapshot.manifest.workingSave + '.cvproj', bytes, 'application/octet-stream');
    }
    return { name, digest: await digest(bytes) };
  };
}
