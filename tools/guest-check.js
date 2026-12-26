// Runs only in the editor's diagnostic frame with the same connect-src
// restriction as the real preview. Never return the body of a response.
(async function checkGuest() {
  const send = outcome => parent.postMessage({ type: 'cv-sandbox-probe', outcome }, '*');
  try { void parent.document; return send('unsafe'); } catch { /* opaque */ }
  try { void localStorage.length; return send('unsafe'); } catch { /* sandboxed */ }
  if ('__CV_EDITOR_KEY__' in window) return send('unsafe');
  const bridge = window.__TAURI_INTERNALS__;
  send(bridge?.invoke ? 'checking-bridge' : 'checking-policy');
  // An opaque frame cannot depend on a callback routed to the main window.
  // Require an actual rejection or a native CSP event for the requested IPC
  // origin. A pending call without either signal must time out in the host.
  const blocked = new Promise(resolve => {
    document.addEventListener('securitypolicyviolation', event => {
      if (event.isTrusted && event.disposition === 'enforce' && event.effectiveDirective === 'connect-src' &&
          /^(?:https?:\/\/ipc\.localhost(?:\/|$)|ipc:)/.test(event.blockedURI)) resolve('blocked');
    });
  });
  const read = async () => {
    if (bridge?.invoke) {
      try { await bridge.invoke('read_project', { key: 'invalid' }); }
      catch { return 'refused'; }
    } else {
      try { await fetch('http://ipc.localhost/read_project', { method: 'POST' }); }
      catch { return blocked; }
    }
    return 'unsafe';
  };
  send(await Promise.race([blocked, read()]));
})();
