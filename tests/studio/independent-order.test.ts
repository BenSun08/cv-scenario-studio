import { describe, expect, it } from 'vitest';
import { Simulation, applicableScenes, parseCustomer } from '@cv/core';
import { replay } from '@cv/scenario';
import { independentOrder } from '../../tools/independent-order';

describe('M3-25a · a separate operator, fleet, switch and delivery plan', () => {
  it('resolves all thirteen scenarios without the development order’s device IDs', () => {
    const order = parseCustomer(independentOrder());
    expect(new Set(order.doors.map(d => d.kind)).size).toBe(4);
    expect(Object.keys(applicableScenes(order))).toHaveLength(13);
    expect(order.doors.map(d => d.id)).toEqual(['entry', 'centre', 'joint-exit', 'tail']);
    expect(order.buttons.some(b => ['combo', 'out2', 'stop'].includes(b.id))).toBe(false);
    const run = new Simulation(order);
    run.advance(0, [{ kind: 'press', id: 'tail-pad' }]);
    run.advance(1200, [{ kind: 'switch', id: 'release-key', on: true }]);
    expect(run.door('tail').phase).toBe('closed');
    run.advance(1500, [{ kind: 'press', id: 'tail-pad' }]);
    expect(run.door('tail').phase).toBe('opening');
    expect(run.events.filter(e => e.kind === 'rule').map(e => e.value)).toEqual(['miss', 'hit']);
  });

  it.each([
    ['commute', 4, 7400], ['release', 4, 10600], ['care', 5, 10200], ['pulse', 2, 2600],
  ] as const)('checks %s against manual time and step totals', (flow, count, end) => {
    const o = independentOrder();
    const result = replay(o, flow, 'batch');
    expect(result.rows.map(r => r.result)).toEqual(Array(count).fill('pass'));
    expect(result.trace.now).toBe(end);
    for (const mode of ['step', 'next', 'fast', 'realtime', 'accelerated'] as const)
      expect(replay(o, flow, mode)).toEqual(result);
  });
});
