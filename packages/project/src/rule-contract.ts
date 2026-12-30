import { customerSchema, id, type Condition, type StateTest, type VehicleRule } from '@cv/core';
import { z } from 'zod';

export const ruleCapability = 'rule-authoring-v1';
const rule = customerSchema.shape.rules.element;
const title = z.string().trim().min(1).max(120);
export const ruleFields = rule.omit({id:true}).extend({title,noop:z.boolean()});
export type RuleSettings = z.infer<typeof ruleFields>;

const code = z.enum(['assist','permission','signal']);
export const presetFields = z.strictObject({code,trigger:id,target:id,title,permission:id.optional()})
  .refine(x=>(x.code==='permission')===(x.permission!==undefined));
export type RulePreset = z.infer<typeof presetFields>;
export const ruleInfo = z.strictObject({
  owner:id,title,revision:z.int().positive(),noop:z.boolean(),
  preset:z.strictObject({code,version:z.literal('1'),required:z.array(id),values:rule}).optional(),
});
export type RuleInfo = z.infer<typeof ruleInfo>;

export function visitTests(c:Condition,visit:(test:StateTest)=>void) {
  if (c.kind==='all' || c.kind==='any') for (const t of c.tests) visitTests(t,visit);
  else if (c.kind==='not') visitTests(c.test,visit);
  else if ('on' in c || 'phase' in c) visit(c);
}

// A pin is historical data. Remap declared object references in the new
// order, without turning the pinned values into active runtime bindings.
export function remapRule(value:VehicleRule,mapped:(id:string)=>string) {
  value.id = mapped(value.id);
  value.scope = value.scope.map(mapped);
  visitTests(value.when,t=>{if ('id' in t) t.id = mapped(t.id);});
  for (const a of [...value.hit,...value.miss]) a.id = mapped(a.id);
}
