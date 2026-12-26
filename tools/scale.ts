import assert from 'node:assert/strict';
import { Engine } from '@cv/core';
import { example } from '@cv/project';
import { observe } from '@cv/scenario';

const sizes = {
  small: { devices: 30, rules: 50, flows: 10, steps: 10, bytes: 2_000_000 },
  medium: { devices: 100, rules: 300, flows: 50, steps: 50, bytes: 10_000_000 },
  large: { devices: 500, rules: 2000, flows: 200, steps: 200, bytes: 50_000_000 },
};
type Size = keyof typeof sizes;
type Axis = keyof typeof sizes.small;
type Profile = typeof sizes.small & { tier: Size; axis: Axis | 'all' };
const axes: Axis[] = ['devices', 'rules', 'flows', 'steps', 'bytes'];
export const profiles: Profile[] = (['small', 'medium', 'large'] as const).flatMap(tier => [
  { tier, axis: 'all' as const, ...sizes[tier] },
  ...(tier === 'small' ? [] : axes.map(axis => ({ tier, axis, ...sizes.small, [axis]: sizes[tier][axis] }))),
]);

// These bench-only rows represent fan-in and data volume. They are deliberately
// separate from the limited M2 schema (one actual rule per button).
export function workload(p: Profile) {
  const devices = Array.from({ length: p.devices }, (_, i) => ({
    id: 'device-' + i, input: i % 2 ? 'inside' : 'outside',
  }));
  const rules = Array.from({ length: p.rules }, (_, i) => ({
    id: 'rule-' + i, device: devices[i % devices.length]!.id,
  }));
  const flows = Array.from({ length: p.flows }, (_, f) =>
    Array.from({ length: p.steps }, (_, s) => {
      const index = (f * p.steps + s) % p.rules;
      return { rule: 'rule-' + index, expectedMs: index % p.devices % 2 ? 7000 : 5000 };
    }));
  return { format: 1, devices, rules, flows, bytes: p.bytes };
}
export type Model = ReturnType<typeof workload>;

export function bytesFor(p: Profile) {
  const data = Buffer.alloc(p.bytes);
  // Fixed non-secret byte pattern. STORE keeps volume independent of entropy.
  for (let i = 0; i < data.length; i++) data[i] = (i * 37 + (i >>> 7)) & 255;
  return data;
}

export function exercise(model: Model) {
  const rules = new Map(model.rules.map(r => [r.id, r.device]));
  const inputs = new Map(model.devices.map(d => [d.id, d.input]));
  assert.equal(rules.size, model.rules.length);
  assert.equal(inputs.size, model.devices.length);
  const { order } = example();
  let decisions = 0;
  let differences = 0;
  let facts = 0;
  for (const flow of model.flows) {
    const engine = new Engine(order);
    for (const step of flow) {
      const button = inputs.get(rules.get(step.rule)!);
      assert.ok(button);
      const start = engine.events.length;
      engine.act({ kind: 'press', button });
      engine.advance(engine.now + 12000);
      const events = engine.events.slice(start);
      const row = observe(events, events[0]!, {
        kind: 'delay', subject: 'D2', durationMs: 12000, expected: step.expectedMs,
      }, engine.now);
      assert.ok(row && row.result !== 'timeout');
      assert.equal(engine.door('D2').phase, 'closed');
      decisions++;
      if (row.result !== 'pass') differences++;
    }
    facts += engine.events.length;
  }
  return { decisions, differences, facts };
}
