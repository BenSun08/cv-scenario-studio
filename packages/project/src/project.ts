import { z } from 'zod';
import { byId, id, orderSchema, parseOrder, type Order } from '@cv/core';

export const capabilities = ['timed-door', 'stop-merge', 'bilingual'] as const;
const projectSchema = z.strictObject({
  projectId: id, revision: z.int().nonnegative(), parent: id.nullable(),
  source: z.strictObject({ ref: id, version: id, verified: z.boolean() }),
  capabilities: z.array(id).max(32),
  order: orderSchema, selected: z.array(id).max(128), notes: z.string().max(1024),
  verification: z.strictObject({ id, buttonId: id, expectedRings: z.int().nonnegative() }),
  resources: z.literal('m2-bus-1'),
});
export type Project = z.infer<typeof projectSchema>;

export function parseProject(input: unknown): Project {
  const data = projectSchema.parse(input);
  if (data.capabilities.length !== capabilities.length || !capabilities.every(c => data.capabilities.includes(c)))
    throw new Error('Unsupported or missing capability in project.capabilities');
  const order = parseOrder(data.order);
  const all = [order.id, ...[order.buttons, order.doors, order.flows, order.requests, order.rules, order.texts]
    .flatMap(group => group.map(item => item.id)), data.projectId, data.verification.id];
  if (new Set(all).size !== all.length) throw new Error('Duplicate project or verification id');
  byId(order.buttons, data.verification.buttonId, 'verification.buttonId');
  if (new Set(data.selected).size !== data.selected.length) throw new Error('Duplicate selected flow');
  for (const key of data.selected) byId(order.flows, key, 'selected');
  return data;
}

export function withDelay(original: Project, valueMs: number): Project {
  const copy = parseProject(original);
  byId(copy.order.doors, 'D2').outsideMs = valueMs;
  return parseProject(copy);
}

export function projectOrder(project: Project): Order {
  const { order, selected, source } = parseProject(project);
  if (!source.verified) throw new Error('Unverified source');
  const flows = selected.map(key => byId(order.flows, key));
  const keys = new Set([...flows.map(f => f.title), ...order.buttons.map(b => b.label)]);
  return parseOrder({
    id: order.id, engine: order.engine, layout: order.layout, doors: order.doors,
    buttons: order.buttons, requests: order.requests, rules: order.rules, flows,
    texts: order.texts.filter(t => keys.has(t.id)),
  });
}
