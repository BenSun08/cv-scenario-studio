import { z } from 'zod';
import { id } from './order';

const list = <T extends z.ZodType>(item: T) => z.array(item).max(4096);
const ids = list(id);
const label = z.string().trim().min(1).max(512);
const words = z.strictObject({ en: label, zh: label });
const ms = z.int().min(1).max(3_600_000);
const delay = z.int().min(0).max(3_600_000);
const color = z.enum(['dark', 'red', 'green']);
const phase = z.enum(['open', 'opening', 'closed', 'closing', 'stopped']);
const source = z.enum(['manual', 'inside', 'outside']);
const initial = z.strictObject({ power: z.boolean(), on: ids, open: ids, obstructed: ids });
const requireSwitches = list(z.strictObject({ id, on: z.boolean() }));
const policy = z.strictObject({
  requires: requireSwitches, memory: z.union([delay, z.literal('until-cancel')]),
  close: z.strictObject({ ms, requires: requireSwitches }).nullable(), renew: z.boolean(),
});
const door = z.strictObject({
  id, section: z.enum(['front', 'rear']), kind: z.enum(['swing-1', 'swing-2', 'slide-1', 'slide-2']),
  direction: z.enum(['front','rear']).optional(),
  openingMs: ms, closingMs: ms, holds: ids, sensor: z.strictObject({ before: z.boolean(), during: z.boolean() }).nullable(),
  manual: policy, inside: policy, outside: policy,
  takeover: list(z.strictObject({ from: source, to: source })),
});
// Pixels are decoded into ImageData only. No file format, path, markup or
// external URL crosses the customer boundary.
export const pixelBlock = z.strictObject({
  width: z.int().min(1).max(256), height: z.int().min(1).max(256),
  rgba: z.string().max(349528).regex(/^[A-Za-z0-9+/]+={0,2}$/),
}).refine(({ width, height, rgba }) => {
  const bytes = width * height * 4;
  const padding = (3 - bytes % 3) % 3;
  if (rgba.length !== Math.ceil(bytes / 3) * 4 || rgba.indexOf('=') !== (padding ? rgba.length - padding : -1)) return false;
  const end = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(rgba[rgba.length - padding - 1]!);
  return !padding || end % (padding === 2 ? 16 : 4) === 0;
}, 'invalid RGBA block');
export const faceStyle = z.strictObject({
  shape: z.enum(['round','square','wide']), color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  finish: z.enum(['matte','steel','raised']), pattern: z.enum(['symbol','stripe','ring','custom']),
});
export const customerFace = faceStyle.extend({ image: pixelBlock.optional() })
  .refine(f => (f.pattern === 'custom') === !!f.image, 'invalid custom graphic');
export type CustomerFace = z.infer<typeof customerFace>;
export type PixelBlock = z.infer<typeof pixelBlock>;
const button = z.strictObject({
  face: customerFace.optional(),
  id, group: id, door: id, name: words, service: z.enum(['board', 'alight', 'door']),
  mount: z.enum(['body', 'wall', 'leaf', 'pole']), leaf: z.int().min(1).max(2).nullable(),
  u: z.number().min(0).max(1), height: z.int().min(600).max(2000), quantity: z.int().positive().nullable(),
  symbol: z.enum(['stop', 'chair', 'stroller', 'combo', 'cane']),
  backlight: z.strictObject({ off: color, standby: color, ready: color, waiting: color, active: color }),
});
const group = z.strictObject({
  id, name: words, requires: requireSwitches, clear: ids, at: z.enum(['opening', 'opened']),
  whenOpenMs: ms.nullable(), onClosing: z.enum(['finish', 'release', 'next-opening']),
  operate: z.strictObject({ door: id, source: z.enum(['inside', 'outside']) }).nullable(),
  repeat: z.strictObject({ retime: z.boolean(), ring: z.boolean(), refresh: z.boolean() }), linked: ids,
  lights: list(z.strictObject({ id, channel: id, ms: ms.nullable(), retime: z.boolean(), residual: z.boolean() })),
  sound: z.strictObject({
    count: z.union([z.int().min(1).max(100), z.literal('continuous')]), ms, gapMs: delay,
    overlap: z.enum(['restart', 'ignore', 'queue']),
  }).nullable(),
});

const state = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['switch', 'sensor', 'light', 'request', 'waiting']), id, on: z.boolean() }),
  z.strictObject({ kind: z.literal('power'), on: z.boolean() }),
  z.strictObject({ kind: z.literal('door'), id, phase }),
]);
export type StateTest = z.infer<typeof state>;
export type Condition = StateTest | { kind: 'all' | 'any'; tests: Condition[] } | { kind: 'not'; test: Condition };
// Bounded nesting prevents a malformed payload from recursing indefinitely.
function condition(depth: number): z.ZodType<Condition> {
  if (!depth) return state;
  const child = condition(depth - 1);
  return z.union([state,
    z.strictObject({ kind: z.enum(['all', 'any']), tests: z.array(child).min(1).max(32) }),
    z.strictObject({ kind: z.literal('not'), test: child }),
  ]);
}
const predicate = condition(5);
const intents = list(z.strictObject({ kind: z.enum(['request', 'release', 'open', 'close', 'reject']), id }));
const rule = z.strictObject({
  id, trigger: z.enum(['press', 'switch', 'power', 'sensor', 'opening', 'opened', 'closing', 'closed']),
  scope: ids.min(1), when: predicate, mode: z.enum(['match', 'enter']),
  priority: z.int().min(0).max(999), hit: intents.min(1), miss: intents,
});
export const operation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('press'), id }),
  z.strictObject({ kind: z.literal('door'), id, open: z.boolean() }),
  z.strictObject({ kind: z.enum(['switch', 'sensor']), id, on: z.boolean() }),
  z.strictObject({ kind: z.literal('power'), on: z.boolean() }),
  z.strictObject({ kind: z.literal('clear') }),
]);
export const observable = z.enum([
  'pressed', 'switched', 'sensor', 'power', 'manual', 'cleared', 'accepted', 'pending', 'expired',
  'repeat', 'released', 'rejected', 'retime', 'demand', 'withdraw', 'on', 'off', 'ring', 'quiet',
  'opening', 'opened', 'closing', 'closed', 'stopped', 'timer', 'cancel', 'takeover', 'protection',
  'backlight', 'held', 'rule', 'intent', 'refresh', 'queued', 'ignored', 'resumed',
]);
export const maxEventValueLength = 128;
const match = z.strictObject({ event: observable, id, value: z.union([z.string().max(maxEventValueLength), z.boolean(), z.number()]).optional() });
const scope = z.enum(['caused', 'all']).default('caused');
const observation = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('count'), target: match, count: z.int().nonnegative(), within: delay, scope }),
  z.strictObject({ kind: z.literal('sequence'), targets: list(match).min(1), within: delay, scope }),
  z.strictObject({ kind: z.literal('state'), test: predicate, within: delay }),
  z.strictObject({ kind: z.literal('duration'), fromStep: id.optional(), start: match, end: match, ms, tolerance: delay, within: ms, scope }),
  z.strictObject({ kind: z.literal('silent'), within: ms, scope }),
]);
const timing = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('delay'), ms: delay }),
  z.strictObject({ kind: z.literal('wait'), test: predicate, stableMs: delay, limitMs: ms }),
]);
export const demoSchema = z.strictObject({
  id, name: words, initial, intervalMs: ms, related: ids,
  steps: list(z.strictObject({
    id, name: words, timing, command: operation.nullable(),
    checks: list(z.strictObject({ id, name: words, expect: observation })).min(1),
  })).min(1),
});
const scene = z.strictObject({
  id: z.enum(['S01', 'S02', 'S03', 'S04', 'S05', 'S06', 'S07', 'S08', 'S09', 'S10', 'S11', 'S12', 'S13']),
  name: words, buttons: ids.min(1),
});
const body = z.strictObject({
  jointMm: z.int().min(0).max(2200),
  sections: z.array(z.strictObject({
    id: z.enum(['front', 'rear']), lengthMm: z.int().min(5000).max(16000),
    axlesMm: z.array(z.int().positive()).min(1).max(4), stationsMm: z.array(z.int().positive()).min(1).max(4),
  })).min(1).max(2),
});
export const captionField = z.enum(['location','permission','feedback','initial','timeout','difference']);
const caption = z.strictObject({ owner:id, field:captionField, words });
export type Caption = z.infer<typeof caption>;
export const customerSchema = z.strictObject({
  captions: z.array(caption).max(100000).optional(),
  format: z.literal('cv-customer/1'), engine: z.literal('sim3.1'), player: z.literal('player3.1'),
  resources: z.literal('fleet3.1'), id, model: words, language: z.enum(['en', 'zh']).default('en'),
  layout: z.enum(['solo-2', 'solo-3', 'artic-3', 'artic-4']), doors: list(door), initial, body: body.optional(),
  switches: list(z.strictObject({ id, name: words, kind: z.enum(['enable', 'stroller']) })),
  channels: list(z.strictObject({ id, icon: z.enum(['bell', 'chair', 'stroller', 'cane', 'driver']) })),
  buttons: list(button), groups: list(group), scenes: list(scene), rules: list(rule), flows: list(demoSchema),
  retention: list(z.strictObject({
    kind: z.enum(['active', 'waiting', 'feedback', 'switch', 'door']), id,
    clock: z.enum(['freeze', 'continue']), resume: z.enum(['wait', 'check', 'restore']),
  })),
});
export type Customer = z.infer<typeof customerSchema>;
export type Words = z.infer<typeof words>;
export type CustomerButton = z.infer<typeof button>;
export type ServiceDoor = z.infer<typeof door>;
export type PassengerGroup = z.infer<typeof group>;
export type Operation = z.infer<typeof operation>;
export type Observable = z.infer<typeof observable>;
export type EventMatch = z.infer<typeof match>;
export type Observation = z.infer<typeof observation>;
export type DemoFlow = z.infer<typeof demoSchema>;
export type DemoStep = DemoFlow['steps'][number];
export type Initial = z.infer<typeof initial>;
export type SceneCode = z.infer<typeof scene>['id'];
export type Intent = z.infer<typeof intents>[number];
export type VehicleRule = z.infer<typeof rule>;

// The 1,220 mm opening has a 670 mm half-frame. A single sliding
// panel travels its full width toward the rear unless the section ends.
export function doorClearance(kind: ServiceDoor['kind'], toRearMm: number, direction?: ServiceDoor['direction']) {
  const side = direction ? direction === 'front' ? -1 : 1 : toRearMm < 1860 ? -1 : 1;
  const extent = (direction: number) => kind === 'slide-2' ? 1220 :
    kind === 'slide-1' && direction === side ? 1830 : 670;
  return { front: extent(-1), rear: extent(1), side };
}
