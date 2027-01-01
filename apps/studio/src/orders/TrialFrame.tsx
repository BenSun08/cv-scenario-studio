import { useEffect, useRef } from 'react';
import { readObservation, type ObservationReply, type ObservationRequest } from '@cv/core';
import { assembleCustomer, digest, previewOrder, sequenceOrder, type StudioProject } from '@cv/project';
import { binary } from '../workspace';

declare const __CV_CUSTOMER_TEMPLATE__: string;
let template: string | undefined;

export async function makeTrial(p: StudioProject, version: number, point?:{key:string;flow?:string|undefined}) {
  const order = point?.flow?sequenceOrder(p,point.flow):previewOrder(p);
  template ??= new TextDecoder('utf-8',{fatal:true}).decode(binary(__CV_CUSTOMER_TEMPLATE__));
  const html = assembleCustomer(template,order);
  const payload = html.match(/name="cv-order" content="([^"]+)"/)?.[1];
  if (!payload) throw Error('缺少播放器数据');
  const fingerprint = await digest(new TextEncoder().encode(payload));
  return { html, version, ...(point?{word:point.key}:{}), fingerprint, order:order.id, session:crypto.randomUUID() };
}
export type Trial = Awaited<ReturnType<typeof makeTrial>>;

// One outstanding probe at a time. Never accept a reply from another view,
// a previous mount, a different output or a non-opaque document.
export function TrialFrame({ trial, output, ready, receive, stop }: {
  trial:Trial; output:string | null; ready:boolean;
  receive:(r:ObservationReply)=>void; stop:(message:string)=>void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const loads = useRef(0);
  const sequence = useRef(0);
  useEffect(() => {
    const target = frame.current!.contentWindow!;
    const { order, fingerprint, session } = trial;
    let received = performance.now();
    let pending: ObservationRequest | undefined;
    let alive = true;
    function tick() {
      if (!alive) return;
      if (performance.now() - received > 8000) {
        alive = false;
        stop('未收到当前播放器的有效状态，试演已关闭。请重新试演。');
        return;
      }
      if (loads.current !== 1) return;
      pending ??= {type:'cv-observe-v1',session,order,fingerprint,output,...(trial.word?{inspect:true as const}:{}),sequence:++sequence.current};
      target.postMessage(pending,'*');
    }
    function message(event:MessageEvent) {
      if (!alive || !pending || loads.current !== 1) return;
      const value = readObservation(pending,target,event);
      if (!value) return;
      pending = undefined;
      if (value.status === 'fault') {
        alive = false;
        stop('播放器运行异常，试演已停止。请检查配置。');
        return;
      }
      received = performance.now();
      receive(value);
    }
    window.addEventListener('message',message);
    const interval = window.setInterval(tick,160);
    tick();
    return () => { alive = false; window.removeEventListener('message',message); window.clearInterval(interval); };
  }, [trial,output,receive,stop]);
  return <iframe title="正式播放器试演" sandbox="allow-scripts" referrerPolicy="no-referrer"
    name={trial.word?'cv-word:'+trial.word:undefined} ref={frame} srcDoc={trial.html} inert={!ready} onLoad={() => {
      if (++loads.current > 1) stop('试演页面已变更，已关闭。请重新试演。');
    }} />;
}
