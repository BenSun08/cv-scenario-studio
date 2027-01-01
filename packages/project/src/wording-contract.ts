import { captionField, id, type Words } from '@cv/core';
import { z } from 'zod';
import type { StudioProject } from './engineering';

export const wordingCapability='project-wording-1';
export const wordingSchema=z.strictObject({
  owner:id, field:z.union([captionField,z.literal('name')]),
  words:z.strictObject({zh:z.string().max(512),en:z.string().max(512)}),
  source:z.enum(['manual','phrase','editor']),
  basis:z.string().max(256*1024).nullable(),
});
export type Wording=z.infer<typeof wordingSchema>;
export const wordKey=(r:Pick<Wording,'owner'|'field'>)=>r.owner+'#'+r.field;

export function storeWords(p:StudioProject,row:Wording) {
  if(!p.manifest.required.includes(wordingCapability)) p.manifest.required.push(wordingCapability);
  const rows=p.studio.wording??=[];
  const index=rows.findIndex(r=>wordKey(r)===wordKey(row));
  if(index<0) rows.push(row);
  else rows[index]=row;
}

// An edit made outside T1 should never mark the other language as reviewed.
// Existing manual text is kept. Its dependency on the old name expires.
export function changedName(p:StudioProject,owner:string,before:Words,next:Words) {
  const zh=before.zh!==next.zh,en=before.en!==next.en;
  if(!zh && !en) return;
  const old=p.studio.wording?.find(r=>r.owner===owner && r.field==='name');
  if(old ? old.source!=='editor' : zh && en) return;
  storeWords(p,{owner,field:'name',source:'editor',words:{...next},basis:null});
}
