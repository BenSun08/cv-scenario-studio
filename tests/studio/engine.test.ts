import { expect, test } from 'vitest';
import { Engine, type Command, type Order } from '@cv/core';
import { example, withDelay } from '@cv/project';
import { flowTrial, Trial, type Step } from '@cv/scenario';

const base = () => example().order;
const press = (button: string): Command => ({ kind: 'press', button });
const step = (id: string, at: number, button: string, check?: Step['check']): Step =>
  ({ id, at, command: press(button), ...(check ? { check } : {}) });

test('R1 replays the first press, one chime both times, and excludes abandoned callbacks and duplicate scores', () => {
  const t = new Trial(base(), [step('silence', 2000, 'stop',
    { kind: 'count', event: 'ring', expected: 0, durationMs: 0 })]);
  t.advance(2000);
  const first = t.engine.events;
  expect(t.results).toMatchObject([{ result: 'difference', actual: 1, expected: 0, at: 2000 }]);
  const abandoned = t.generation;
  t.retry('silence');
  t.advance(5000, abandoned);
  expect(t.engine.now).toBeLessThan(2000);
  t.advance(2000);
  expect(t.engine.events).toEqual(first);
  expect(t.history).toHaveLength(1);
  expect(t.history[0]!.results).toEqual(t.results);
  expect(t.results).toHaveLength(1);
  expect(t.engine.events.filter(e => e.kind === 'ring')).toHaveLength(1);
});

test('R2 uses full-open to closing and retains independent 5 s on repeated retries at 11.4 s', () => {
  const order = withDelay(example(), 3000).order;
  const t = flowTrial(order, order.flows[0]!, 7000);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) t.retry('flow-out');
    t.advance(11399);
    expect(t.results).toHaveLength(0);
    t.advance(11400);
    expect(t.results).toMatchObject([{ actual: 3000, expected: 5000, result: 'difference', at: 11400 }]);
    expect(t.engine.events.filter(e => ['opened', 'closing'].includes(e.kind)).map(e => e.at)).toEqual([8400,11400]);
    expect(t.history).toHaveLength(attempt);
  }
  expect(order.flows[0]!.expectedMs).toBe(5000);
});

function background(order: Order, open = true, repeat = true) {
  const steps = [
    ...(open ? [step('outside', 0, 'outside')] : []),
    step('first', 5000, 'stop', { kind: 'count', event: 'ring', durationMs: 1300, expected: 1 }),
    ...(repeat ? [step('again', 5800, 'stop', { kind: 'quiet', durationMs: 1000 })] : []),
  ];
  return new Trial(order, steps);
}

test('R3 keeps background door closure with or without repeat, and isolates related retiming', () => {
  for (const [open, repeat] of [[true, true], [true, false], [false, true]] as const) {
    const t = background(base(), open, repeat);
    t.advance(6800);
    expect(t.engine.events.filter(e => e.kind === 'closing').map(e => [e.at, e.command]))
      .toEqual(open ? [[6400, 'outside']] : []);
    expect(t.engine.events.filter(e => e.kind === 'ring')).toHaveLength(1);
    expect(t.engine.events.filter(e => e.kind === 'accepted')).toHaveLength(1);
    if (repeat) expect(t.results[1]).toMatchObject({ at: 6800, result: 'pass', actual: 0 });
  }
  const order = base();
  order.requests[0]!.retime = true;
  const t = background(order);
  t.advance(6800);
  expect(t.results[1]).toMatchObject({ result: 'difference', at: 6800 });
  expect(t.engine.events.filter(e => e.kind === 'retime').map(e => e.command)).toEqual(['again', 'again']);
});

test('step checkpoint restores a still-open earlier observation, active feedback, queue and evidence', () => {
  const t = background(base());
  t.advance(6799);
  expect(t.results).toHaveLength(1);
  t.advance(6800);
  const before = t.engine.events;
  const scores = t.results;
  t.retry('again');
  expect(t.results).toHaveLength(0);
  expect(t.engine.stop).toBe(true);
  expect(t.engine.now).toBe(5000);
  t.advance(6800);
  expect(t.engine.events).toEqual(before);
  expect(t.results).toEqual(scores);
  expect(t.results.map(r => r.at)).toEqual([6300, 6800]);
  expect(() => new Engine(withDelay(example(), 3000).order).restore(t.engine.snapshot())).toThrow(/order/);
});

test('frame rate and step size cannot change event order, command ancestry or scores', () => {
  const run = (increment: number) => {
    const t = background(base());
    for (let n = 0; n < 6800; n += increment) t.advance(Math.min(n + increment, 6800));
    for (const fact of t.engine.events) for (const parent of fact.parents) {
      expect(parent).toBeLessThan(fact.id);
      expect(t.engine.events[parent - 1]?.command).toBe(fact.command);
    }
    return [t.engine.events, t.results, t.engine.snapshot()];
  };
  expect(run(16)).toEqual(run(64));
  expect(run(64)).toEqual(run(6800));
});

test('two requests share STOP without stale expiration or premature release', () => {
  const e = new Engine(base());
  e.act(press('stop'));
  e.act(press('stop'));
  e.advance(500);
  e.act(press('access'));
  expect(e.events.filter(x => x.kind === 'ring')).toHaveLength(2);
  e.act({ kind: 'release', request: 'ordinary' });
  expect(e.stop).toBe(true);
  e.advance(2600);
  expect(e.stop).toBe(true);
  e.advance(5500);
  expect(e.stop).toBe(false);
  expect(e.events.filter(x => ['stopOn', 'stopOff'].includes(x.kind)).map(x => x.at)).toEqual([0, 5500]);
});

test('two independent holds defer a full restart and other doors keep their own schedule', () => {
  const order = base();
  order.buttons.push({ id: 'third', doorId: 'D3', label: 'label-out', mount: 'body' });
  order.rules.push({ id: 'open3', action: 'outside', buttonId: 'third', targetId: 'D3' });
  const e = new Engine(order);
  e.act(press('outside')); e.act(press('third'));
  const hold = (at: number, reason: 'sensor' | 'stroller', on: boolean) => {
    e.advance(1400 + at); e.act({ kind: 'hold', door: 'D2', reason, on });
  };
  hold(2000, 'stroller', true);
  hold(8000, 'sensor', true);
  hold(10000, 'stroller', false);
  expect(e.door('D2').due).toBeNull();
  hold(12000, 'sensor', false);
  expect(e.door('D2').due).toBe(18400);
  e.act({kind: 'clear'});
  e.advance(18400);
  expect(e.events.filter(x => x.kind === 'closing').map(x => [x.subject, x.at])).toEqual([['D3', 6400], ['D2', 18400]]);
});

test('sensor at the exact deadline prevents a false close, and no sensor means manual only', () => {
  const e = new Engine(base());
  e.act(press('outside'));
  e.enqueue('hold', 6400, { kind: 'hold', door: 'D2', reason: 'sensor', on: true });
  e.act({ kind: 'door', door: 'D1', open: true });
  e.advance(60000);
  expect(e.events.filter(x => x.kind === 'closing')).toHaveLength(0);
  expect(e.door('D1').phase).toBe('open');
  e.act({kind: 'hold', door: 'D1', reason: 'sensor', on: true});
  expect(e.door('D1').sensor).toBe(false);
});

test('reverse from partial progress, preserve control source, then power down without stale motion', () => {
  const order = base();
  order.doors[1]!.openingMs = 2000;
  const e = new Engine(order);
  e.act(press('outside'));
  e.advance(8200);
  expect(e.position('D2')).toBeCloseTo(0.6);
  e.act({ kind: 'hold', door: 'D2', reason: 'sensor', on: true });
  e.advance(8999);
  expect(e.door('D2').phase).toBe('opening');
  e.advance(9000);
  expect(e.door('D2')).toMatchObject({ phase: 'open', source: 'outside', due: null });
  e.act({ kind: 'hold', door: 'D2', reason: 'sensor', on: false });
  e.advance(15000);
  e.act(press('stop'));
  e.act({kind: 'power', on: false});
  e.advance(30000);
  e.act({kind: 'power', on: true});
  e.advance(60000);
  expect(e.door('D2').phase).toBe('stopped');
  expect(e.position('D2')).toBeCloseTo(2/3);
  expect(e.stop).toBe(false);
  expect(e.events.some(x => x.kind === 'closed')).toBe(false);
});
