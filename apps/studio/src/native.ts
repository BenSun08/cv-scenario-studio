import { invoke, isTauri } from '@tauri-apps/api/core';

declare global {
  interface Window { readonly __CV_EDITOR_KEY__?: string }
}

export const desktop = isTauri();

export function probeWorkspace(): Promise<string> {
  return invoke('probe_workspace', { key: window.__CV_EDITOR_KEY__ });
}
