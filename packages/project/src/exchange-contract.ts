import { customerSchema, demoSchema, id } from '@cv/core';
import { z } from 'zod';

// Format 3 describes the M3 data handoff. M2's experimental reader and
// editor keep their original formats. No project archive is read here.
const shape = customerSchema.shape;
const words = shape.model;
const door = shape.doors.element;
const button = shape.buttons.element;
const group = shape.groups.element;
const nonempty = z.string().trim().min(1).max(1024);
const identifiers = z.array(id);
export const sampleCapabilities = [
  'vehicle-attachments', 'request-bindings', 'per-source-doors', 'power-retention',
  'rule-branches', 'flow-observations', 'bilingual-reviews', 'private-cases',
] as const;
const manifest = z.strictObject({
  id, orderId: id, snapshot: id, application: z.literal('0.1.0'), format: z.literal(3), minimumReader: z.literal(3),
  engine: shape.engine, player: shape.player, resources: shape.resources, customer: shape.format,
  revision: z.int().positive(), workingSave: z.int().positive(), deliveryRevision: z.null(),
  parent: z.strictObject({ project: id, snapshot: id, revision: z.int().positive() }),
  required: identifiers.min(1),
});
const vehicle = z.strictObject({
  id: z.literal('vehicle'), layout: shape.layout, body: shape.body.unwrap(),
  doors: z.array(door.pick({ id: true, section: true, kind: true }).extend({
    leaves: z.array(z.strictObject({ id })).min(1).max(2),
  })),
  mounts: z.array(button.pick({ door: true, mount: true, u: true, height: true }).extend({ id, leaf: id.nullable() })),
});
const types = z.array(z.strictObject({ id, version: nonempty,
  role: z.enum(['button', 'switch', 'indicator', 'buzzer', 'obstruction']) }));
const devices = z.strictObject({
  types,
  buttons: z.array(button.pick({ id: true, name: true, service: true, quantity: true, symbol: true, backlight: true })
    .extend({ type: id, mountId: id, material: nonempty })),
  switches: z.array(shape.switches.element.extend({ type: id })),
  channels: z.array(shape.channels.element.extend({ type: id })),
  sensors: z.array(z.strictObject({ id, door: id, type: id })),
  buzzer: z.strictObject({ id, type: id, sound: id }),
});
const rules = z.strictObject({
  inputs: z.array(z.strictObject({ id, button: id, group: id })),
  policies: z.array(door.omit({ section: true, kind: true, direction: true }).extend({ door: id, sensorId: id.nullable() })),
  groups: z.array(group.extend({ sound: group.shape.sound.unwrap().extend({ id, device: id }).nullable() })),
  logic: shape.rules, retention: z.array(z.strictObject({ id, value: shape.retention.element })),
});
const text = z.strictObject({
  id, owner: id, field: z.enum(['model', 'name']), parameter: z.strictObject({
    owner: id, token: z.literal('length'), unit: z.literal('m'),
  }).nullable(),
  override: words.nullable(), reviewed: words, verified: z.boolean(),
});
const source = z.strictObject({
  id, owner: id, field: z.string(), current: nonempty, origin: z.enum(['specification', 'manual', 'reference', 'template']),
  version: nonempty, locator: nonempty, reference: z.union([z.number(), z.boolean(), nonempty, z.null()]),
  checkedValue: z.union([z.number(), z.boolean(), nonempty, z.null()]),
  overridden: z.boolean(), state: z.enum(['verified', 'pending']), note: nonempty,
});
const assets = z.strictObject({ references: z.array(z.strictObject({
  id, type: z.enum(['audio', 'geometry', 'phrases', 'notices']), version: shape.resources,
  bytes: z.int().positive(), sha256: z.string().regex(/^[a-f0-9]{64}$/),
})).min(1) });

export const exchangeSchema = z.strictObject({
  manifest, order: customerSchema.pick({ id: true, model: true, initial: true, language: true }).extend({ note: nonempty }),
  vehicle, devices, rules, assets,
  scenarios: z.strictObject({ id, scenes: shape.scenes, flows: shape.flows, selected: identifiers, free: z.literal(true) }),
  translations: z.strictObject({ entries: z.array(text) }),
  verification: z.strictObject({
    version: nonempty, cases: z.array(z.strictObject({ id, rule: id, branch: z.enum(['hit', 'miss']), sequence: demoSchema })),
  }),
  sources: z.strictObject({
    records: z.array(source), overrides: identifiers,
    pending: z.array(z.strictObject({ owner: id, field: nonempty, target: id, expected: nonempty, reason: nonempty })),
  }),
});
export type ExchangeSample = z.infer<typeof exchangeSchema>;
export type ResourceReference = ExchangeSample['assets']['references'][number];
