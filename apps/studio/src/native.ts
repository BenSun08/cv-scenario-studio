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
  guest.srcdoc = '<!doctype html><meta http-equiv="Content-Security-Policy" content="connect-src \'none\'">' +
    '<script>' + atob(__CV_GUEST_DIAGNOSTIC__) + '</script>';
  return new Promise<string>((resolve, reject) => {
    let stage = 'loading';
    const timeout = window.setTimeout(() => finish('timeout-' + stage), 7500);
    function finish(outcome: string) {
      clearTimeout(timeout);
      window.removeEventListener('message', receive);
      guest.remove();
      if (outcome === 'refused' || outcome === 'blocked') resolve(outcome);
      else reject(new Error('隔离验证失败 ' + outcome));
    }
    function receive(event: MessageEvent) {
      if (event.origin !== 'null' || event.source !== guest.contentWindow || event.data?.type !== 'cv-sandbox-probe') return;
      const { outcome } = event.data;
      if (outcome === 'checking-bridge' || outcome === 'checking-policy') stage = outcome;
      else finish(outcome);
    }
    window.addEventListener('message', receive);
    document.body.append(guest);
  });
}

export async function probeWorkspace(): Promise<string> {
  const restriction = await checkGuest();
  for (const command of ['read_project', 'probe_workspace']) {
    const refused = await invoke(command, { key: 'invalid' }).then(() => false, () => true);
    if (!refused) throw new Error('工作区权限校验异常 ' + command);
  }
  const denied = await invoke('order_library', { key: 'invalid', session: '', action: { kind: 'describe' } })
    .then(() => false, () => true);
  if (!denied) throw Error('订单库权限校验异常');
  const path = await invoke<string>('probe_workspace', { key: window.__CV_EDITOR_KEY__ });
  return (restriction === 'blocked' ? '隔离页连接已阻止' : '隔离页读取已拒绝') + ' · ' + path;
}
