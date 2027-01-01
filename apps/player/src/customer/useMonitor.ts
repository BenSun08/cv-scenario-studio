import { useEffect, useRef } from 'react';
import { monitorRequest, observation, type ObservationReply } from '@cv/core';
import type { Playback } from './usePlayback';

// A standalone file stays silent. An opaque, scripted srcdoc can only answer
// read-only queries about its own public inputs. It never accepts an action.
export function useMonitor(app: Playback) {
  const live = useRef(app);
  live.current = app;
  useEffect(() => {
    if (window.parent === window || document.URL !== 'about:srcdoc' || window.origin !== 'null') return;
    try { void parent.document; return; } catch { /* isolated */ }
    const payload = document.querySelector<HTMLMetaElement>('meta[name=cv-order]')?.content;
    if (!payload) return;
    let fingerprint = '';
    let active = true;
    let ready = false;
    void crypto.subtle.digest('SHA-256',new TextEncoder().encode(payload)).then(bytes => {
      if (active) fingerprint = Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
    }).catch(()=>{ /* no response without a verified payload */ });
    let pointed:string|undefined;
    function readLabel(e:Event) {
      if(e.target instanceof Element) {
        const key=e.target.closest<HTMLElement>('[data-word]')?.dataset.word;
        if(key) pointed=key;
      }
    }
    document.addEventListener('focusin',readLabel);
    document.addEventListener('click',readLabel,true);
    function receive(e: MessageEvent) {
      if (e.source !== window.parent || !fingerprint ||
        !['null','file://','tauri://localhost','http://tauri.localhost','https://tauri.localhost'].includes(e.origin)) return;
      const check = monitorRequest.safeParse(e.data);
      const { engine, run, fault } = live.current;
      if (!check.success || check.data.fingerprint !== fingerprint || check.data.order !== engine.order.id) return;
      const { output } = check.data;
      if (output !== null && !engine.order.channels.some(c=>c.id === output)) return;
      // Verify the first usable frame once per player. Enlarging a panel
      // hides the vehicle without suspending the running simulation.
      if (!ready) {
        const vehicle = document.querySelector('.fleet');
        if (!vehicle || vehicle.getBoundingClientRect().height < 60 || !document.querySelector('main button:enabled')) return;
        ready = true;
      }
      const reply: ObservationReply = { ...check.data, type:'cv-observation-v1',
        ...(check.data.inspect && pointed?{pointed}:{}),status:fault ? 'fault' : run.status, data:observation(engine,output) };
      window.parent.postMessage(reply,'*');
    }
    window.addEventListener('message',receive);
    return () => {
      active=false;
      document.removeEventListener('focusin',readLabel);
      document.removeEventListener('click',readLabel,true);
      window.removeEventListener('message',receive);
    };
  },[]);
}
