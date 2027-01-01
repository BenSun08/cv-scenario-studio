import type { Caption, Customer, CustomerButton } from '@cv/core';
import { labels, type Language } from './messages';

// The fleet phrase resource is versioned. Overlay only reviewed, public
// captions and use the same lookups for live guidance and historical events.
export function reviewedLabels(order:Customer,language:Language) {
  const builtIn=labels(order,language);
  const rows=new Map(order.captions?.map(row=>[row.owner+'#'+row.field,row.words[language]]));
  const caption=(owner:string,field:Caption['field'])=>rows.get(owner+'#'+field);
  const reasonList=(ids:string[])=>ids.map(key=>{
    const id=key.startsWith('switch:')?key.slice(7):key;
    return caption(key==='rule'?order.id:id,'permission')??builtIn.reasonList([key]);
  }).join(builtIn.t(' + ','、'));
  function guidanceKey(missing:string[],group:string) {
    const key=missing[0]?.replace(/^switch:/,'');
    if(key==='rule') return order.id+'#permission';
    if(key && order.switches.some(s=>s.id===key)) return key+'#permission';
    return group+'#name';
  }
  return {...builtIn,caption,reasonList,guidanceKey,
    placement:(b:CustomerButton)=>caption(b.id,'location')??builtIn.placement(b),
    color:(id:string)=>caption(id,'feedback')??builtIn.color(id)};
}
export type Copy=ReturnType<typeof reviewedLabels>;

// A preview can start at a public label just as if the reader had selected
// a scene. Never change any operation, run, clock, or order data here.
export function reviewPoint() {
  if(window.parent===window || document.URL!=='about:srcdoc' || window.origin!=='null') return null;
  return /^cv-word:([A-Za-z][\w-]{0,63})#(name|location|permission|feedback|initial|timeout|difference)$/.exec(window.name);
}
