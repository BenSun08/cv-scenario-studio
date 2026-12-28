import { describe, expect, it } from 'vitest';
import type { DemoStep } from '@cv/core';
import { DemoRun, runBatch, replay } from '@cv/scenario';
import { fleet } from '../../tools/fleet';
import { eventCount, flow, lampDuration, out2, pressStop, regressionCase, silent, step } from '../../tools/m3-cases';

const closing = { kind: 'door', id: 'D2', open: false } as const;
const opening = { ...closing, open: true };
const trigger = { kind: 'sensor', id: 'D2', on: true } as const;
const wait = (ms = 500): DemoStep => ({
  ...step('protect', trigger, 0, eventCount('protection', 'D2')),
  timing: { kind: 'wait', test: { kind: 'door', id: 'D2', phase: 'closing' }, stableMs: ms, limitMs: 8000 },
});
function session(steps: DemoStep[], mode: 'auto' | 'guided' | 'batch' = 'auto') {
  const o = fleet();
  o.initial.open = ['D2'];
  o.flows = [flow(o, steps)];
  return new DemoRun(o, 'test-flow', mode);
}

describe('M3-11…14 · clocks, independent observations and rewind', () => {
  it.each([17, 136, 5000])('anchors an initially true wait before the first %i ms tick and on rewind', stride => {
    const first = { ...step('first', pressStop, 0, eventCount('pressed', 'stop')),
      timing: { kind: 'wait', test: { kind: 'power', on: true }, stableMs: 500, limitMs: 500 } } as const;
    const run = session([first]);
    for (let round = 0; round < 2; round++) {
      for (let at = stride; run.status === 'running' && at <= 5000; at += stride) run.advance(at);
      expect(run.engine.trace().commands.map(c => c.at)).toEqual([500]);
      expect(run.status).toBe('done');
      run.restart();
    }
    const afterSkip = session([wait(), first]);
    afterSkip.advance(8000);
    afterSkip.skip();
    afterSkip.advance(9000);
    expect(afterSkip.rows[1]).toMatchObject({ at: 8500, result: 'pass' });
  });

  it('stops before another same-time action on a known mismatch and leaves longer observations open', () => {
    const steps = [step('press', pressStop, 0, eventCount('ring', 'ordinary', 0), eventCount('ring', 'ordinary', 1, 800)),
      step('close', closing, 0, eventCount('closing', 'D2'))];
    const run = session(steps);
    run.advance(1000);
    expect(run.status).toBe('difference');
    expect(run.now).toBe(0);
    expect(run.engine.door('D2').phase).toBe('open');
    expect(run.engine.trace().commands.map(c => c.action)).toEqual([pressStop]);
    expect(run.rows[0]!.checks).toHaveLength(1);
    run.retry();
    run.advance(1000);
    expect(run.status).toBe('difference');
    expect(run.rows).toHaveLength(1);
    run.continueAfterDifference();
    run.advance(1000);
    expect(run.rows[0]!.checks.map(c => c.reason)).toEqual(['extra', 'matched']);
    expect(run.rows[1]).toMatchObject({ at: 0, result: 'pass' });
    const batch = session(steps, 'batch');
    batch.advance(1000);
    expect(run.rows).toEqual(batch.rows);
  });

  it.each(['auto', 'batch'] as const)('observes a transient state between simultaneous commands in %s', mode => {
    const run = session([
      step('press', pressStop, 0, { kind: 'state', test: { kind: 'light', id: 'bell', on: true }, within: 1000 }),
      step('clear', { kind: 'clear' }, 0, { kind: 'state', test: { kind: 'light', id: 'bell', on: false }, within: 0 }),
    ], mode);
    run.advance(1200);
    expect(run.rows.map(r => [r.result, r.checks[0]!.at])).toEqual([['pass', 0], ['pass', 0]]);
    expect(run.engine.channels).toEqual([]);
  });

  it.each([false, true])('settles a close after simultaneous inputs before checking global counts (protect %s)', protect => {
    const order = fleet();
    order.initial.on = ['enable'];
    order.flows = [flow(order, [
      step('press', out2, 0, eventCount('accepted', 'open-out2')),
      step('observe', { ...trigger, on: false }, 6400,
        { kind: 'count', target: { event: 'closing', id: 'D2' }, count: protect ? 0 : 1, scope: 'all', within: 0 },
        { kind: 'state', test: { kind: 'door', id: 'D2', phase: protect ? 'open' : 'closing' }, within: 0 }),
      step('other', protect ? trigger : pressStop, 0, { kind: 'state', test: { kind: 'power', on: true }, within: 0 }),
    ])];
    for (const mode of ['auto', 'batch'] as const) {
      const run = new DemoRun(order, 'test-flow', mode);
      run.advance(10000);
      expect(run.engine.events.filter(e => e.kind === 'closing').map(e => e.at)).toEqual(protect ? [] : [6400]);
      expect(run.rows[1]!.checks.map(c => [c.reason, c.at])).toEqual([['matched', 6400], ['matched', 6400]]);
      expect(run.summary.pass).toBe(3);
    }
  });

  it('does not decide absence until another same-time input can release a stored request', () => {
    const run = session([
      step('store', { kind: 'press', id: 'out3' }, 0, eventCount('accepted', 'open-out3')),
      step('activate', { kind: 'switch', id: 'enable', on: true }, 0, eventCount('accepted', 'open-out3')),
    ]);
    run.advance(0);
    expect(run.rows.map(r => r.result)).toEqual(['pass', 'pass']);
    expect(run.engine.events.filter(e => e.kind === 'accepted')).toHaveLength(1);
    expect(run.rows[0]!.checks[0]!.evidence).toEqual(run.rows[1]!.checks[0]!.evidence);
  });

  it('requires continuous truth, including equality at the original deadline', () => {
    for (const second of [2000, 7500, 7501]) {
      const run = session([wait()]);
      run.advance(0, [closing]);
      run.advance(300, [opening]);
      run.advance(second, [closing]);
      run.advance(9000);
      expect(run.engine.events.filter(e => e.kind === 'sensor').map(e => e.at))
        .toEqual(second > 7500 ? [] : [second + 500]);
      expect(run.status).toBe(second > 7500 ? 'timeout' : 'done');
    }
  });

  it('TEST-014 freezes timeout, skips without sending, anchors next to skip', () => {
    const run = session([wait(), step('regular', pressStop, 800, eventCount('pressed', 'stop'))]);
    run.advance(8000);
    expect(run.status).toBe('timeout');
    run.advance(18000);
    expect(run.now).toBe(8000);
    run.skip();
    run.advance(8799);
    expect(run.engine.events).toHaveLength(0);
    run.advance(8800);
    expect(run.engine.trace().commands.map(c => [c.at, c.action])).toEqual([[8800, pressStop]]);
    expect(run.summary).toMatchObject({ pass: 1, timeout: 1, difference: 0 });
  });

  it('can wait again from the same state without fabricating an action', () => {
    const run = session([wait()]);
    run.advance(8000);
    run.waitAgain();
    run.advance(8300, [closing]);
    run.advance(9000);
    expect(run.timeouts).toEqual([{ step: 'protect', at: 8000 }]);
    expect(run.summary.pass).toBe(1);
    expect(run.engine.trace().commands.map(c => c.at)).toEqual([8300, 8800]);
  });

  it('TEST-009 observes overlapping 1.3s light and 1s silence until 1.8s, freezes while paused', () => {
    const run = session([step('one', pressStop, 0, lampDuration('bell', 1300), lampDuration('driver', 1300)),
      step('two', pressStop, 800, silent)]);
    run.advance(500);
    run.pause();
    run.advance(10500);
    expect(run.now).toBe(500);
    run.resume();
    run.advance(1300);
    expect(run.summary.pass).toBe(1);
    run.advance(1799);
    expect(run.status).toBe('running');
    run.advance(1800);
    expect(run.summary.pass).toBe(2);
    expect(run.status).toBe('done');
  });

  it('retains matching rows, causal order, and measures early interruption from another command', () => {
    const run = session([
      step('one', pressStop, 0, { kind: 'sequence', targets: [{ event: 'accepted', id: 'ordinary' },
        { event: 'on', id: 'bell' }, { event: 'ring', id: 'ordinary' }], within: 0, scope: 'caused' },
      lampDuration('bell', 1300)),
      step('two', { kind: 'clear' }, 500, { kind: 'state', test: { kind: 'light', id: 'bell', on: false }, within: 0 }),
    ]);
    run.advance(1500);
    expect(run.status).toBe('difference');
    expect(run.rows[0]!.checks.map(c => [c.reason, c.actual])).toEqual([['matched', 3], ['early', 500]]);
  });

  it('separates wrong order, missing, extra, timeout, tolerance, and state already true', () => {
    const run = session([
      step('initial', null, 0, { kind: 'state', test: { kind: 'door', id: 'D2', phase: 'open' }, within: 0 }),
      step('one', pressStop, 0,
        { kind: 'sequence', targets: [{ event: 'ring', id: 'ordinary' }, { event: 'on', id: 'bell' }], scope: 'caused', within: 0 },
        eventCount('ring', 'ordinary', 2), eventCount('ring', 'ordinary', 0),
        { kind: 'state', test: { kind: 'door', id: 'D1', phase: 'open' }, within: 2000 },
        { ...lampDuration('bell', 1290), tolerance: 10 } as ReturnType<typeof lampDuration>),
    ], 'batch');
    run.advance(3000);
    expect(run.rows[1]!.checks.map(x => x.reason)).toEqual(['order', 'missing', 'extra', 'timeout', 'matched']);
    expect(run.engine.trace().commands).toHaveLength(1);
  });

  it('rewinds from a late failure, keeps earlier observations, rejects stale callbacks and old configuration', () => {
    const run = session([
      step('one', pressStop, 0, lampDuration('bell', 1300)),
      step('two', pressStop, 300, eventCount('ring', 'ordinary', 1, 1200)),
      step('three', { kind: 'switch', id: 'enable', on: true }, 200, eventCount('ring', 'ordinary', 0)),
    ]);
    run.advance(2000);
    const first = run.generation;
    expect(run.status).toBe('difference');
    expect(run.now).toBe(1500);
    run.retry();
    expect(run.history).toHaveLength(1);
    expect(run.engine.switches).toHaveLength(0);
    expect(run.rows[0]!.result).toBe('pending');
    run.advance(9000, [], first);
    expect(run.now).toBe(300);
    run.advance(1500);
    expect(run.summary).toMatchObject({ pass: 2, difference: 1 });
    expect(() => session([wait()]).engine.restore(run.engine.snapshot())).toThrow(/configuration/);
    run.continueAfterDifference();
    expect(run.status).toBe('done');
    run.restart();
    expect(run.now).toBe(0);
    expect(run.summary.pass).toBe(0);
  });

  it('guided deviations run real operations, unfulfilled checks cannot advance, takeover preserves site', () => {
    const run = session([step('one', pressStop, 5000, eventCount('accepted', 'ordinary')), wait()], 'guided');
    run.advance(90, [opening]);
    expect(run.cursor).toBe(0);
    expect(run.deviations).toHaveLength(1);
    run.advance(100, [pressStop]);
    expect(run.cursor).toBe(1);
    expect(run.engine.channels).toContain('bell');
    run.takeOver();
    run.advance(1000, [closing]);
    expect(run.engine.channels).toContain('bell');
    run.advance(6000);
    expect(run.engine.events.filter(e => e.kind === 'sensor')).toHaveLength(0);
    expect(run.engine.door('D2').phase).toBe('closed');
  });

  it('keeps two simultaneous guided differences without stranding an already executed step', () => {
    const run = session([
      step('press', pressStop, 0, lampDuration('bell', 1300)),
      step('release', { kind: 'clear' }, 0, eventCount('ring', 'ordinary', 1)),
      step('again', pressStop, 0, eventCount('ring', 'ordinary', 1)),
    ], 'guided');
    run.advance(0, [pressStop]);
    run.advance(500, [{ kind: 'clear' }]);
    expect(run.failedStep).toBe(0);
    expect(run.summary.difference).toBe(2);
    run.continueAfterDifference();
    expect(run.current?.id).toBe('again');
    run.advance(900, [pressStop]);
    expect(run.status).toBe('done');
    expect(run.summary).toMatchObject({ difference: 2, pass: 1 });
  });

  it('batch keeps differences, marks missed steps and continues other flows independently', () => {
    const o = fleet();
    o.flows = [flow(o, [step('wrong', pressStop, 0, eventCount('ring', 'ordinary', 0)), wait(),
      step('unreachable', pressStop, 300, silent)], 'batch-a'),
      flow(o, [step('clean', pressStop, 0, eventCount('accepted', 'ordinary'))], 'batch-b')];
    expect(runBatch(o).map(r => r.rows.map(row => row.result)))
      .toEqual([['difference', 'timeout', 'uncovered'], ['pass']]);
  });

  it('loop retains completed details until the next round and pauses on differences', () => {
    const run = session([step('one', pressStop, 100, eventCount('accepted', 'ordinary'))]);
    run.loop = true;
    run.advance(899);
    expect(run.rows).toHaveLength(1);
    expect(run.completed).toBe(1);
    run.advance(900);
    expect(run.now).toBe(0);
    expect(run.round).toBe(2);
    expect(run.rows).toHaveLength(0);
    expect(run.engine.events).toHaveLength(0);
  });

  it('advances repeated rounds across multiple deadlines in one tick or separate steps', () => {
    const make = () => session([
      step('once', pressStop, 100, eventCount('accepted', 'ordinary')),
      step('again', pressStop, 300, eventCount('repeat', 'ordinary', 1, 100)),
    ]);
    const jump = make(), fine = make();
    for (const r of [jump, fine]) r.loop = true;
    jump.advance(2600);
    for (let i = 0; i < 26; i++) fine.advance(fine.now + 100);
    expect(jump.round).toBe(3);
    expect(jump.round).toBe(fine.round);
    for (const r of [jump, fine]) r.loop = false;
    jump.advance(600);
    for (let i = 0; i < 5; i++) fine.advance(fine.now + 100);
    expect(jump.status).toBe('done');
    expect(jump.completed).toBe(3);
    expect(jump.engine.trace()).toEqual(fine.engine.trace());
    expect(jump.rows).toEqual(fine.rows);
  });

  it('pauses on the first final mismatch while other checks on that step are still pending', () => {
    const create = (mode: 'auto' | 'batch' | 'guided') => session([
      step('first', pressStop, 0, eventCount('ring', 'ordinary', 0),
        { kind: 'state', test: { kind: 'door', id: 'D1', phase: 'opening' }, within: 5000 }),
      step('next', { ...opening, id: 'D1' }, 1000, eventCount('pressed', 'stop', 0)),
    ], mode);
    const run = create('auto');
    run.advance(6000);
    expect(run.now).toBe(0);
    expect(run.status).toBe('difference');
    expect(run.engine.trace().commands).toHaveLength(1);
    expect(run.rows[0]!.checks.map(x => x.reason)).toEqual(['extra']);
    run.continueAfterDifference();
    run.advance(6000);
    expect(run.status).toBe('done');
    expect(run.rows[0]!.checks.map(x => x.reason)).toEqual(['extra', 'matched']);
    expect(run.summary).toMatchObject({ pass: 1, difference: 1 });
    const batch = create('batch');
    batch.advance(6000);
    expect(batch.rows).toEqual(run.rows);
    const guided = create('guided');
    guided.advance(0, [pressStop]);
    expect(guided.status).toBe('difference');
    guided.retry();
    expect(guided.rows).toHaveLength(0);
  });

  it('guided observation-only duration follows its actual preceding press into the next operation', () => {
    const run = session([
      step('start', pressStop, 0, eventCount('pressed', 'stop')),
      step('watch', null, 0, { kind: 'duration', fromStep: 'start', start: { event: 'on', id: 'bell' },
        end: { event: 'off', id: 'bell' }, ms: 500, tolerance: 0, within: 1800, scope: 'caused' }),
      step('clear', { kind: 'clear' }, 500, { kind: 'state', test: { kind: 'light', id: 'bell', on: false }, within: 0 }),
    ], 'guided');
    run.advance(0, [pressStop]);
    expect(run.current?.id).toBe('clear');
    expect(run.rows[1]!.result).toBe('pending');
    run.advance(500, [{ kind: 'clear' }]);
    expect(run.deviations).toEqual([]);
    expect(run.status).toBe('done');
    expect(run.summary.pass).toBe(3);
  });

  it('R2 starts with a rejected press, then enables, opens and observes without inventing step-five input', () => {
    const o = regressionCase('R2');
    const run = new DemoRun(o, 'R2');
    run.advance(15000);
    expect(run.engine.trace().commands.map(c => [c.at, c.action.kind])).toEqual([[2000, 'press'], [5000, 'switch'], [7000, 'press']]);
    expect(run.engine.events.some(e => e.kind === 'rejected' && e.at === 2000)).toBe(true);
    expect(run.rows[4]).toMatchObject({ at: 8400, command: null, result: 'difference' });
    run.retry();
    expect(run.now).toBe(8400);
    expect(run.engine.door('D2').due).toBe(11400);
  });

  it('includes deadline events, differentiates other commands in the same millisecond', () => {
    const o = regressionCase('R3');
    const final = o.flows[0]!.steps.at(-1)!;
    final.checks.push({ id: 'forbidden', name: final.name,
      expect: { ...eventCount('closing', 'D2', 0, 600), scope: 'all' } as ReturnType<typeof eventCount> });
    const run = new DemoRun(o, 'R3', 'batch');
    run.advance(6800);
    expect(run.rows.at(-1)!.checks.map(x => x.reason)).toEqual(['matched', 'extra']);
  });

  it('a same-instant flow obstruction beats a pending auto-close', () => {
    const o = fleet();
    o.initial.on = ['enable'];
    o.flows = [flow(o, [step('first', out2, 0, eventCount('opened', 'D2', 1, 1400)),
      step('block', trigger, 6400, { kind: 'state', test: { kind: 'sensor', id: 'D2', on: true }, within: 0 })])];
    const run = new DemoRun(o, 'test-flow');
    run.advance(10000);
    expect(run.engine.events.some(e => e.kind === 'closing')).toBe(false);
    expect(run.summary.pass).toBe(2);
  });
});

describe('M3-15 · counterexamples and controls', () => {
  it.each(['R1', 'R2', 'R3', 'R3-no-door', 'R3-no-repeat', 'R3-retime', 'TEST-013'] as const)(
    '%s is independent of the time adapter', id => {
      const order = regressionCase(id);
      const initial = replay(order, id, 'next');
      for (const mode of ['realtime', 'accelerated', 'step', 'fast', 'batch'] as const)
        expect(replay(order, id, mode)).toEqual(initial);
      const wrong = id === 'R1' || id === 'R2' || id === 'R3-retime';
      expect(initial.rows.at(-1)?.result).toBe(wrong ? 'difference' : 'pass');
      if (id === 'R3') {
        expect(initial.trace.events.find(e => e.kind === 'closing')).toMatchObject({ at: 6400, step: 'background' });
        expect(initial.rows.at(-1)!.checks[0]!.at).toBe(6800);
      }
      if (wrong) {
        const run = new DemoRun(order, id);
        for (let i = 1; i <= 3; i++) {
          run.advance(20000);
          expect(run.status).toBe('difference');
          expect(run.summary.difference).toBe(1);
          expect(run.engine.events.filter(e => e.kind === 'ring')).toHaveLength(id === 'R2' ? 0 : 1);
          if (id === 'R2') expect(run.rows.at(-1)!.checks[0]).toMatchObject({ actual: 3000, at: 11400 });
          run.retry();
        }
        expect(run.history).toHaveLength(3);
      }
    });
});
