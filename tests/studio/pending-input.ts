import { createOrder, type StudioProject } from '@cv/project';
import { sampleResources } from '../../tools/resource-catalog';

export const fields = {
  on: ['enable', 'former-switch', 'Switch'],
  open: ['D1', 'former-door', 'Door'],
  obstructed: ['D2', 'former-obstruction', 'Door'],
} as const;

export function pendingInitial(list: keyof typeof fields) {
  const p:StudioProject = createOrder({number:'INPUT-7',layout:'solo-3',language:'zh'},sampleResources());
  const [first,target,expected] = fields[list];
  p.order.initial[list] = [first,target];
  const owner = p.order.id;
  p.sources.pending.push({owner,field:'/initial/'+list+'/1',target,expected,reason:'confirmed record not yet available'});
  for (const [index,key] of p.order.initial[list].entries()) {
    const field = '/initial/'+list+'/'+index;
    p.sources.records.push({...p.sources.records[0]!,id:'source-'+key,owner,field,current:'order.json#'+field,
      checkedValue:key,state:index===1?'pending':'verified',note:'basis-'+key,overridden:true,reference:'reference-'+key});
    p.sources.overrides.push('source-'+key);
  }
  return p;
}
