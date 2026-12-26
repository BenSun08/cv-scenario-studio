// Fixed diagnostic for the editor's sandbox. It never returns file contents.
(async function checkGuest() {
  let outcome = 'unsafe';
  try {
    try { void parent.document; return; } catch { /* expected */ }
    try { void localStorage.length; return; } catch { /* expected */ }
    if ('__CV_EDITOR_KEY__' in window) return;
    const bridge = window.__TAURI_INTERNALS__;
    if (!bridge?.invoke) outcome = 'no-bridge';
    else {
      try { await bridge.invoke('read_project', { key: 'invalid' }); }
      catch { outcome = 'refused'; }
    }
  } finally {
    parent.postMessage({ type: 'cv-sandbox-probe', outcome }, '*');
  }
})();
