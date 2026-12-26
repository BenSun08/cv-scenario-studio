import { invoke, isTauri } from '@tauri-apps/api/core';

declare global {
  interface Window { readonly __CV_EDITOR_KEY__?: string }
}

export const desktop = isTauri();

export async function probeWorkspace(): Promise<string> {
  const refused = await invoke('probe_workspace', { key: 'invalid' }).then(() => false, () => true);
  if (!refused) throw new Error('工作区权限校验异常');
  return invoke('probe_workspace', { key: window.__CV_EDITOR_KEY__ });
}
