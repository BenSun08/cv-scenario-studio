import { expect, it } from 'vitest';
import { byId, parseCustomer, Simulation } from '@cv/core';
import { World, origin } from '../../packages/core/src/world';
import { doorEvent, request } from '../../packages/core/src/riders';
import { fleet } from '../../tools/fleet';

it.each(['opening', 'opened'] as const)('M3-04 injected %s clears only matching demand, once', edge => {
  const order = fleet('solo-2');
  byId(order.groups, 'ordinary').at = edge;
  const world = new World(order, order.initial, 'injected');
  request(world, world.group('ordinary'), 'stop', origin);
  request(world, world.group('accessible'), 'access', origin);
  world.emit(origin, 'intent', 'synthetic', 'open:D1');
  expect(world.state.channels).toHaveLength(3);
  doorEvent(world, 'D1', 'opening', origin);
  expect(world.state.channels.includes('bell')).toBe(edge === 'opened');
  doorEvent(world, 'D1', 'opened', origin);
  expect(world.state.channels.slice().sort()).toEqual(['chair', 'driver']);
  expect(world.state.events.filter(e => e.kind === 'released')).toHaveLength(1);
});

it('M3-04 short preset can convert to next real opening after an injected close', () => {
  const order = fleet('solo-2');
  const group = byId(order.groups, 'ordinary');
  group.onClosing = 'next-opening';
  order.initial.open = ['D1'];
  const world = new World(order, order.initial, 'injected');
  request(world, group, 'stop', origin);
  expect(world.state.requests[0]?.due).toBe(1300);
  doorEvent(world, 'D1', 'closing', origin);
  expect(world.state.requests[0]?.due).toBeNull();
  expect(world.state.demands.every(d => d.due === null)).toBe(true);
  doorEvent(world, 'D2', 'opening', origin);
  expect(world.state.channels).toHaveLength(0);
});

it('rejects static tied branches even before a customer presses the button', () => {
  const o = fleet();
  const rule = { id: 'one', trigger: 'press', scope: ['stop'], when: { kind: 'power', on: true }, mode: 'match',
    priority: 1, hit: [{ kind: 'request', id: 'ordinary' }], miss: [] } as const;
  expect(() => parseCustomer({ ...o, rules: [rule, { ...rule, id: 'two', hit: [{ kind: 'release', id: 'ordinary' }] }] }))
    .toThrow(/conflict.*ordinary/);
});

it('a frozen pulse remains silent during power loss and resumes its remaining physical interval', () => {
  const o = fleet();
  o.retention = [
    { kind: 'active', id: 'ordinary', clock: 'freeze', resume: 'restore' },
    { kind: 'feedback', id: 'ordinary', clock: 'freeze', resume: 'restore' },
  ];
  const s = new Simulation(o);
  s.advance(0, [{ kind: 'press', id: 'stop' }]);
  s.advance(100, [{ kind: 'power', on: false }]);
  expect(s.ringing).toBe(false);
  s.advance(2100, [{ kind: 'power', on: true }]);
  expect(s.ringing).toBe(true);
  s.advance(2300);
  expect(s.ringing).toBe(false);
  expect(s.events.filter(e => e.kind === 'ring')).toHaveLength(1);
});

it('manual open under a live obstruction never starts an unsensed timer', () => {
  const o = fleet();
  const s = new Simulation(o);
  s.advance(0, [{ kind: 'door', id: 'D1', open: true }]);
  s.advance(95000);
  expect(s.door('D1')).toMatchObject({ phase: 'open', due: null });
  expect(() => s.advance(95001, [{ kind: 'sensor', id: 'D1', on: true }])).toThrow(/sensor/);
});

it('records an independent finite request while a switch is held and releases it on the miss branch', () => {
  const o = fleet();
  o.rules.push({ id: 'stroller-light', trigger: 'switch', scope: ['stroller'], mode: 'enter', priority: 3,
    when: { kind: 'switch', id: 'stroller', on: true }, hit: [{ kind: 'request', id: 'with-pram' }],
    miss: [{ kind: 'release', id: 'with-pram' }] });
  const sim = new Simulation(o);
  sim.advance(100, [{ kind: 'switch', id: 'stroller', on: true }]);
  expect(sim.channels).toContain('pram-light');
  sim.advance(500, [{ kind: 'switch', id: 'stroller', on: false }]);
  expect(sim.channels).toHaveLength(0);
  expect(sim.events.filter(e => e.kind === 'rule').map(e => e.value)).toEqual(['hit', 'miss']);
});
