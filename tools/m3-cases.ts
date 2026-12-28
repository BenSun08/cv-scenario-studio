import type { Customer, DemoFlow, DemoStep, Observation, Operation } from '@cv/core';
import { fleet, words } from './fleet';

export const eventCount = (event: 'ring' | 'accepted' | 'closing' | 'opened' | 'pressed' | 'repeat' | 'protection',
  id: string, count = 1, within = 0): Observation =>
  ({ kind: 'count', target: { id, event }, count, within, scope: 'caused' });

export function step(id: string, command: Operation | null, ms: number, ...checks: Observation[]): DemoStep {
  return { id, name: words('Action ' + id, '操作 ' + id), command, timing: { kind: 'delay', ms },
    checks: checks.map((expect, i) => ({ id: id + '-expect-' + i, name: words('Check ' + id, '检查 ' + id), expect })) };
}

export function flow(order: Customer, steps: DemoStep[], id = 'test-flow'): DemoFlow {
  return { id, name: words('Synthetic test', '合成测试'), initial: structuredClone(order.initial),
    related: [], intervalMs: 800, steps };
}
export const pressStop = { kind: 'press', id: 'stop' } as const;
export const out2 = { kind: 'press', id: 'out2' } as const;
export const silent = { kind: 'silent', scope: 'caused', within: 1000 } as const;
export const lampDuration = (id: string, ms: number): Observation => ({
  kind: 'duration', start: { event: 'on', id }, end: { event: 'off', id }, scope: 'caused',
  ms, tolerance: 0, within: ms + 1000,
});
export function regressionCase(name: 'R1' | 'R2' | 'R3' | 'R3-retime' | 'R3-no-repeat' | 'R3-no-door' | 'TEST-013') {
  const o = fleet(name === 'R2' ? 'solo-2' : 'solo-3');
  o.initial.on = ['enable'];
  const g = o.groups[0]!;
  let steps: DemoStep[];
  if (name === 'R1') steps = [step('first', pressStop, 0, eventCount('ring', 'ordinary', 0, 2000))];
  else if (name === 'R2') {
    o.doors[1]!.outside.close!.ms = 3000;
    o.initial.on = [];
    const opened = { kind: 'door', id: 'D2', phase: 'open' } as const;
    steps = [
      step('blocked', out2, 2000, silent),
      step('permission', { kind: 'switch', id: 'enable', on: true }, 3000,
        { kind: 'state', test: { kind: 'switch', id: 'enable', on: true }, within: 0 }),
      step('outside-action', out2, 2000, eventCount('accepted', 'open-out2')),
      step('observe-opening', null, 0, { kind: 'state', test: opened, within: 2000 }),
      { ...step('wait-auto', null, 0, {
        kind: 'duration', fromStep: 'outside-action', start: { event: 'opened', id: 'D2' },
        end: { event: 'closing', id: 'D2' }, ms: 5000, tolerance: 120, within: 32000, scope: 'caused',
      }), timing: { kind: 'wait', test: opened, stableMs: 0, limitMs: 12000 } },
    ];
  } else if (name === 'TEST-013') {
    g.lights[0]!.ms = 1000;
    g.lights[1]!.ms = 3000;
    g.repeat.retime = true;
    steps = [
      step('first', pressStop, 0, lampDuration('bell', 1000), lampDuration('driver', 5000)),
      step('again', pressStop, 2000, eventCount('ring', 'ordinary', 0, 3000)),
    ];
  } else {
    steps = name === 'R3-no-door' ? [] : [step('background', out2, 0, eventCount('opened', 'D2', 1, 1400))];
    steps.push(step('first', pressStop, 5000, eventCount('ring', 'ordinary')));
    if (name !== 'R3-no-repeat') steps.push(step('again', pressStop, 800, silent));
    g.repeat.retime = name === 'R3-retime';
  }
  o.flows = [flow(o, steps, name)];
  return o;
}
