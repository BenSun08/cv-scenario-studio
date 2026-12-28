import { describe, expect, it } from 'vitest';
import { parseCustomer, Simulation, type VehicleRule } from '@cv/core';
import { fleet } from '../../tools/fleet';

const enable = { kind: 'switch', id: 'enable', on: true } as const;
const opening = { kind: 'door', id: 'D1', open: true } as const;
const rule: VehicleRule = {
  id: 'access-rule', trigger: 'switch', scope: ['enable'], mode: 'enter', priority: 1,
  when: { kind: 'all', tests: [enable, { kind: 'not', test: { kind: 'switch', id: 'stroller', on: true } }] },
  hit: [{ kind: 'request', id: 'ordinary' }], miss: [],
};

describe('M3-02/03 SIM3 and K3', () => {
  it('evaluates power loss for retained requests without enabling new requests or motion', () => {
    const order = fleet();
    order.retention.push({ kind: 'active', id: 'ordinary', clock: 'freeze', resume: 'restore' });
    order.rules = [{ ...rule, trigger: 'power', scope: ['vehicle'], when: { kind: 'power', on: false },
      hit: [{ kind: 'release', id: 'ordinary' }, { kind: 'request', id: 'accessible' }, { kind: 'open', id: 'D2' }] }];
    const sim = new Simulation(order);
    sim.advance(0, [{ kind: 'press', id: 'stop' }]);
    expect(sim.requests).toHaveLength(1);
    sim.advance(30, [{ kind: 'power', on: false }]);
    expect(sim.events.find(e => e.kind === 'rule')).toMatchObject({ at: 30, value: 'hit' });
    expect(sim.requests).toHaveLength(0);
    expect(sim.events.filter(e => e.kind === 'released').map(e => e.value)).toEqual(['rule']);
    expect(sim.door('D2').phase).toBe('closed');
    sim.advance(80, [{ kind: 'power', on: true }]);
    expect(sim.requests).toHaveLength(0);
    expect(sim.events.filter(e => e.kind === 'resumed' || e.kind === 'opening')).toHaveLength(0);
  });

  it('keeps every transition, identity and timestamp across partitions', () => {
    function run(split: boolean) {
      const order = fleet();
      order.rules = [rule];
      const sim = new Simulation(order);
      sim.advance(10, [enable, opening]);
      if (split) for (let t = 10; t < 2010; t += 71) sim.advance(t);
      sim.advance(2010);
      const trace = sim.trace();
      expect(trace.engine).toBe('sim3.1');
      expect(trace.events.map(f => f.kind)).toEqual(expect.arrayContaining(['switched', 'intent', 'accepted', 'released']));
      const end = trace.events.at(-1)!;
      expect(end).toMatchObject({ kind: 'opened', at: 2010, command: 'c2' });
      expect(trace.events[end.parents[0]! - 1]!.kind).toBe('opening');
      expect(end.task).toBeGreaterThan(0);
      expect(sim.requests).toHaveLength(0);
      return trace;
    }
    expect(run(true)).toEqual(run(false));
  });

  it('distinguishes entering a condition from matching it and scopes rules', () => {
    const order = fleet();
    order.rules = [rule, { ...rule, id: 'parallel', mode: 'match', when: { kind: 'any', tests: [enable] },
      hit: [{ kind: 'request', id: 'accessible' }] }];
    const sim = new Simulation(order);
    sim.advance(0, [enable, enable, { ...enable, id: 'stroller' }]);
    expect(sim.events.filter(e => e.kind === 'intent').map(e => e.subject))
      .toEqual(['access-rule', 'parallel', 'parallel']);
    expect(sim.requests.map(r => r.group)).toEqual(['ordinary', 'accessible']);
    expect(sim.events.filter(e => e.kind === 'repeat')).toHaveLength(1);
  });

  it('merges equal actions, refuses ties and resolves intentional priority', () => {
    const order = fleet();
    const other = { ...rule, id: 'override' };
    order.rules = [rule, other];
    const sim = new Simulation(order);
    sim.advance(0, [enable]);
    expect(sim.events.filter(e => e.kind === 'accepted' || e.kind === 'repeat')).toHaveLength(1);
    order.rules[1] = { ...other, when: enable, hit: [{ kind: 'reject', id: 'ordinary' }] };
    expect(() => new Simulation(order).advance(0, [enable])).toThrow(/conflict.*ordinary/);
    order.rules[1].priority = 4;
    const winner = new Simulation(order);
    winner.advance(0, [enable]);
    expect(winner.requests).toHaveLength(0);
    expect(winner.events.filter(e => e.kind === 'rejected').map(e => e.subject)).toEqual(['ordinary']);
  });

  it('rejects contradictory tests and aborts unbounded event cascades', () => {
    const order = fleet();
    order.rules = [{ ...rule, when: { kind: 'all', tests: [enable, { ...enable, on: false }] } }];
    expect(() => parseCustomer(order)).toThrow(/contradictory/);
    order.rules = (['opening', 'closing'] as const).map(trigger => ({
      ...rule, id: 'cycle-' + trigger, trigger, scope: ['D1'], mode: 'match', when: { kind: 'power', on: true },
      hit: [{ kind: trigger === 'opening' ? 'close' : 'open', id: 'D1' }],
    }));
    expect(() => new Simulation(order).advance(0, [opening])).toThrow(/budget|cycle/);
  });

  it('applies half-open validity, protection before due closing, and monotone time', () => {
    const sim = new Simulation(fleet());
    sim.advance(0, [{ kind: 'press', id: 'out3' }]);
    sim.advance(8000, [enable]);
    expect(sim.events.filter(e => e.at === 8000).slice(0, 2).map(e => e.kind)).toEqual(['expired', 'released']);
    expect(sim.door('D3').phase).toBe('closed');
    sim.advance(8100, [{ kind: 'press', id: 'out2' }]);
    sim.advance(14500, [{ kind: 'sensor', id: 'D2', on: true }]);
    expect(sim.door('D2').phase).toBe('open');
    expect(sim.events.some(e => e.kind === 'closing')).toBe(false);
    expect(() => sim.advance(1)).toThrow();
    expect(() => sim.advance(Infinity)).toThrow();
  });
});
