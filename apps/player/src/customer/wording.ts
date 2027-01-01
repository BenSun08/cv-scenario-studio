import { switchReason, type Caption, type Customer, type CustomerButton } from '@cv/core';
import { labels, type Language } from './messages';

// The fleet phrase resource is versioned. Overlay only reviewed, public
// captions and use the same lookups for live guidance and historical events.
export function reviewedLabels(order:Customer,language:Language) {
  const builtIn=labels(order,language);
  const rows=new Map(order.captions?.map(row=>[row.owner+'#'+row.field,row.words[language]]));
  const caption=(owner:string,field:Caption['field'])=>rows.get(owner+'#'+field);
  const owners=new Map(order.switches.map(s=>[switchReason(s.id),s.id]));
  owners.set('rule',order.id);
  const permissionKey=(reason:string)=>{
    const owner=owners.get(reason);
    return owner && owner+'#permission';
  };
  const reasonList=(ids:string[])=>ids.map(reason=>{
    const key=permissionKey(reason);
    return key && rows.get(key) || builtIn.reasonList([reason]);
  }).join(builtIn.t(' + ','、'));
  const guidanceKey=(missing:string[],group:string)=>permissionKey(missing[0]??'')??group+'#name';
  return {...builtIn,caption,reasonList,guidanceKey,permissionKey,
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
