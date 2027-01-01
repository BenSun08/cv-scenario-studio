import { customerSchema, demoSchema, id, observable } from '@cv/core';
import { z } from 'zod';

export const verificationCapability='verification-replay-1';
// Only Studio drafts can omit expectations. The customer contract and format 3 remain strict.
const step=demoSchema.shape.steps.element;
export const draftSequence=demoSchema.extend({
  steps:z.array(step.extend({checks:z.array(step.shape.checks.element).max(4096)})).max(4096),
});
const hold=z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('sensor')}),
  z.strictObject({kind:z.literal('switch'),id}),
]);
export type Hold=z.infer<typeof hold>;
const takeover=customerSchema.shape.doors.element.shape.takeover.element.shape;
// Keep the format 3 case field order stable for the decoded snapshot index.
const fields={id,rule:id};
export const caseSchema=z.discriminatedUnion('branch',[
  z.strictObject({...fields,branch:z.enum(['hit','miss','unchanged','shared','power']),sequence:draftSequence}),
  z.strictObject({...fields,branch:z.literal('holds'),first:hold,last:hold,sequence:draftSequence}),
  z.strictObject({...fields,branch:z.literal('takeover'),...takeover,sequence:draftSequence}),
]);
export type CheckCase=z.infer<typeof caseSchema>;
type Goal<T> = T extends CheckCase ? Omit<T,'sequence'|'id'> : never;
export type BranchGoal=Goal<CheckCase>;
export function goalOf(c:CheckCase):BranchGoal {
  const {id:_,sequence:__,...goal}=c;
  return goal;
}

const index=z.int().nonnegative();
const value=z.union([z.number(),z.string().max(262144),z.boolean(),z.null()]);
const event=z.strictObject({
  id:index,at:index,step:id.nullable(),kind:observable,subject:id,value,previous:value,
});
const check=z.strictObject({
  id,at:index,reason:z.enum(['matched','early','late','missing','extra','order','timeout']),
  actual:z.number().nullable(),evidence:z.array(index),
});
const outcome=z.strictObject({
  step:id,at:index,start:index,command:id.nullable(),
  result:z.enum(['pending','pass','difference','timeout','uncovered']),checks:z.array(check).max(4096),
});
const hash=z.string().regex(/^[a-f0-9]{64}$/);
export const recordSchema=z.strictObject({
  owner:id,snapshot:id,at:z.iso.datetime(),engine:id.or(z.literal('sim3.1')),
  verifier:id,vehicle:hash,program:hash,target:z.string().max(320).nullable(),
  sequence:demoSchema,elapsed:index,rows:z.array(outcome).max(4096),witness:z.array(event).max(100),
  events:z.array(event),
});
export type RunRecord=z.infer<typeof recordSchema>;
