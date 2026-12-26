import { z } from 'zod';

export const id = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/)
  .refine(value => !Object.hasOwn(Object.prototype, value), 'reserved id');
const text = z.string().max(512).refine(value => !!value.trim(), 'empty text');
const duration = z.int().min(1).max(60000);
export const doorSchema = z.strictObject({
  id, kind: z.enum(['swing-1', 'swing-2', 'slide-1', 'slide-2']),
  sensor: z.boolean(), openingMs: duration, closingMs: duration,
  outsideMs: duration.nullable(), insideMs: duration.nullable(),
});
const button = z.strictObject({ id, doorId: id, mount: z.enum(['body', 'leaf']), label: id });
const request = z.strictObject({ id, stopMs: duration, bellMs: duration, retime: z.boolean(), clearDoorId: id });
const rule = z.strictObject({ id, buttonId: id, action: z.enum(['outside', 'inside', 'request']), targetId: id });
const flow = z.strictObject({ id, buttonId: id, doorId: id, expectedMs: duration, title: id });
const list = <T extends z.ZodType>(item: T) => z.array(item).max(128);
export const orderSchema = z.strictObject({
  id, engine: z.literal('m2.1'), layout: z.enum(['solo-2', 'solo-3', 'artic-3', 'artic-4']),
  doors: list(doorSchema), buttons: list(button), requests: list(request), rules: list(rule),
  flows: list(flow), texts: list(z.strictObject({ id, zh: text, en: text })),
});
export type Order = z.infer<typeof orderSchema>;
export type Door = z.infer<typeof doorSchema>;
export type Flow = Order['flows'][number];
export type Button = Order['buttons'][number];
export type RequestGroup = Order['requests'][number];
export type Source = 'outside' | 'inside' | 'manual';

export function byId<T extends { id: string }>(items: readonly T[], key: string, path = 'id'): T {
  const result = items.find(item => item.id === key);
  if (!result) throw new Error('Missing reference ' + path + ' → ' + key);
  return result;
}

export function parseOrder(input: unknown): Order {
  const order = orderSchema.parse(input);
  const seen = new Set<string>([order.id]);
  for (const group of ['doors', 'buttons', 'requests', 'rules', 'flows', 'texts'] as const) {
    for (const item of order[group]) {
      if (seen.has(item.id)) throw new Error('Duplicate id in ' + group + ': ' + item.id);
      seen.add(item.id);
    }
  }
  if (order.doors.length !== Number(order.layout.at(-1))) throw new Error('layout / doors');
  for (const d of order.doors) {
    if (!d.sensor && (d.outsideMs !== null || d.insideMs !== null))
      throw new Error(d.id + ' automatic close requires sensor');
  }
  for (const b of order.buttons) {
    byId(order.doors, b.doorId, b.id + '.doorId');
    byId(order.texts, b.label, b.id + '.label');
    if (order.rules.filter(r => r.buttonId === b.id).length !== 1)
      throw new Error('Expected one rule for ' + b.id);
  }
  for (const group of order.requests) byId(order.doors, group.clearDoorId, group.id + '.clearDoorId');
  for (const r of order.rules) {
    byId(order.buttons, r.buttonId, r.id + '.buttonId');
    if (r.action === 'request') byId(order.requests, r.targetId, r.id + '.targetId');
    else byId(order.doors, r.targetId, r.id + '.targetId');
  }
  for (const f of order.flows) {
    byId(order.buttons, f.buttonId, f.id + '.buttonId');
    byId(order.texts, f.title, f.id + '.title');
    const d = byId(order.doors, f.doorId, f.id + '.doorId');
    const action = order.rules.find(r => r.buttonId === f.buttonId && r.targetId === d.id)?.action;
    if (!action || action === 'request' || d[action === 'outside' ? 'outsideMs' : 'insideMs'] === null)
      throw new Error('Flow requires a timed door reference: ' + f.id);
  }
  return order;
}
