import { invoke, isTauri } from '@tauri-apps/api/core';

declare global {
  interface Window { readonly __CV_EDITOR_KEY__?: string }
}

export const desktop = isTauri();

declare const __CV_GUEST_DIAGNOSTIC__: string;

// Exercise a separate unprivileged document with the preview's sandbox flags.
// Neither the diagnostic nor any IPC calls are shipped to customers.
async function checkGuest() {
  const guest = document.createElement('iframe');
  guest.setAttribute('sandbox', 'allow-scripts');
  guest.hidden = true;
  guest.srcdoc = '<!doctype html><script>' + atob(__CV_GUEST_DIAGNOSTIC__) + '</script>';
  return new Promise<string>((resolve, reject) => {
    const timeout = window.setTimeout(() => finish('timeout'), 7500);
    function finish(outcome: string) {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      guest.remove();
      if (outcome === 'refused' || outcome === 'no-bridge') resolve(outcome);
      else reject(new Error('隔离验证失败 ' + outcome));
    }
    function receive(event: MessageEvent) {
      if (event.origin === 'null' && event.source === guest.contentWindow && event.data?.type === 'cv-sandbox-probe')
        finish(event.data.outcome);
    }
    window.addEventListener('message', receive);
    document.body.append(guest);
  });
}

export async function probeWorkspace(): Promise<string> {
  const restriction = await checkGuest();
  const refused = await invoke('probe_workspace', { key: 'invalid' }).then(() => false, () => true);
  if (!refused) throw new Error('工作区权限校验异常');
  const path = await invoke<string>('probe_workspace', { key: window.__CV_EDITOR_KEY__ });
  return (restriction === 'no-bridge' ? '隔离页无工程接口' : '隔离页读取已拒绝') + ' · ' + path;
}
