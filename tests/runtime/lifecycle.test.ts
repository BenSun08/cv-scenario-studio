import { expect, it } from 'vitest';
import { idle } from '../fixtures/m1-expectations';
import { activate, init, select, step } from './helpers';
import type { RuntimeCommandInput, RuntimeState } from '../../src/domain/commands';

const stopped = [{ type: 'CANCEL_BUZZER_TIMEOUT', timerToken: 1 }, { type: 'STOP_AUDIO' }];
const withDoor = (state: RuntimeState) => step(state, { type: 'SET_DOOR_STATE', doorId: 'DOOR_1', state: 'OPEN' }).state;

it('initializes only installed doors and restarts the demo with a fresh single event', () => {
  const original = init('order-a');
  expect(original).toMatchObject({ orderId: 'order-a', layoutId: 'solo-3', lifecycle: 'READY', nextEventSequence: 2,
    nextTimerSequence: 1, outputs: idle });
  expect(original.events).toEqual([expect.objectContaining({ type: 'DEMO_INITIALIZED', sequence: 1, elapsedMs: 0 })]);
  const result = step(withDoor(activate()), { type: 'RESET_DEMO' }, 300);
  expect(result.effects).toEqual(stopped);
  expect(result.state).toMatchObject({ lifecycle: 'READY', outputs: idle, orderId: 'order-c', layoutId: 'solo-3',
    nextTimerSequence: 2, nextEventSequence: 2 });
  expect(result.state.doorStates).toEqual({ DOOR_1: 'CLOSED', DOOR_2: 'CLOSED', DOOR_3: 'CLOSED' });
  expect(result.state.events).toEqual([expect.objectContaining({ type: 'DEMO_INITIALIZED', sequence: 1, elapsedMs: 300 })]);
  expect(result.state.events[0]!.message).toContain('复位');
  expect(result.state.activeDirection).toBeUndefined();
  expect(result.state.selectedBindingId).toBeUndefined();
  expect(result.state.pendingTimer).toBeUndefined();
});

for (const lifecycle of ['READY', 'SELECTED', 'ACTIVE'] as const) {
  function prepare() {
    const ready = init('order-c', 'artic-4');
    const opened = step(ready, { type: 'SET_DOOR_STATE', doorId: 'DOOR_4', state: 'OPEN' }).state;
    return lifecycle === 'READY' ? opened : lifecycle === 'SELECTED' ? select(opened) : activate(opened);
  }

  it(`${lifecycle} rejects unknown, absent or mismatched inputs without mutating the trace`, () => {
    const before = prepare();
    for (const input of [
      { type: 'SELECT_REQUEST', bindingId: 'order-b-normal' },
      { type: 'SELECT_REQUEST', bindingId: 'bad' },
      { type: 'SELECT_LAYOUT', layoutId: 'artic-2' },
      { type: 'SELECT_ORDER', orderId: 'country' },
      { type: 'SET_DOOR_STATE', doorId: 'DOOR_5', state: 'OPEN' },
      { type: 'SET_DOOR_STATE', doorId: 'toString', state: 'OPEN' },
      { type: 'SET_DOOR_STATE', doorId: 'DOOR_2', state: 'open' },
      { type: 'PRESS_TRIGGER', direction: 'other' },
      { type: 'PRESS_TRIGGER' }, { type: 'UNDEFINED_COMMAND' },
    ]) {
      const result = step(before, input as RuntimeCommandInput);
      expect(result.state).toBe(before);
      expect(result.effects).toEqual([]);
      expect(result.feedback).toMatch(/\S/);
    }
    if (lifecycle !== 'SELECTED') {
      const result = step(before, { type: 'PRESS_TRIGGER', direction: 'alighting' });
      expect(result.state).toBe(before);
      expect(result.effects).toEqual([]);
      expect(result.feedback).toMatch(/\S/);
    }
  });

  it(`${lifecycle} no-ops on unchanged layout/door, same selection and inactive functional reset`, () => {
    const before = prepare();
    expect(before.lifecycle).toBe(lifecycle);
    expect(before.doorStates.DOOR_4).toBe('OPEN');
    const inputs: RuntimeCommandInput[] = [
      { type: 'SELECT_LAYOUT', layoutId: 'artic-4' },
      { type: 'SET_DOOR_STATE', doorId: 'DOOR_4', state: 'OPEN' },
    ];
    if (lifecycle !== 'READY') inputs.push({ type: 'SELECT_REQUEST', bindingId: 'order-c-wheelchair' });
    if (lifecycle !== 'ACTIVE') inputs.push({ type: 'RESET_FUNCTION' });
    for (const input of inputs) {
      const result = step(before, input);
      expect(result.state).toBe(before);
      expect(result.effects).toEqual([]);
      expect(result.feedback).toBeUndefined();
    }
  });

  it(`${lifecycle} layout change forgets absent doors, keeps order and advances only the event sequence`, () => {
    const before = prepare();
    const { state, effects } = step(before, { type: 'SELECT_LAYOUT', layoutId: 'solo-2' }, 81);
    expect(effects).toEqual(lifecycle === 'ACTIVE' ? stopped : []);
    expect(state).toMatchObject({ lifecycle: 'READY', layoutId: 'solo-2', orderId: 'order-c', outputs: idle,
      nextTimerSequence: before.nextTimerSequence, nextEventSequence: 3 });
    expect(state.doorStates).toEqual({ DOOR_1: 'CLOSED', DOOR_2: 'CLOSED' });
    expect(state.events.map(e => e.type)).toEqual(['DEMO_INITIALIZED', 'LAYOUT_SELECTED']);
    expect(state.events[1]).toMatchObject({ elapsedMs: 81, layoutId: 'solo-2', previousLayoutId: 'artic-4', sequence: 2 });
    expect([state.activeDirection, state.selectedBindingId, state.pendingTimer]).toEqual([undefined, undefined, undefined]);
    for (const doorId of ['DOOR_3', 'DOOR_4'] as const) {
      const rejected = step(state, { type: 'SET_DOOR_STATE', doorId, state: 'OPEN' });
      expect(rejected.state).toBe(state);
      expect(rejected.effects).toEqual([]);
      expect(rejected.feedback).toMatch(/\S/);
    }
    const back = step(state, { type: 'SELECT_LAYOUT', layoutId: 'artic-4' }).state;
    expect(back.doorStates).toEqual({ DOOR_1: 'CLOSED', DOOR_2: 'CLOSED', DOOR_3: 'CLOSED', DOOR_4: 'CLOSED' });
  });

  it(`${lifecycle} always re-initializes a selected order, even on reselection`, () => {
    const before = prepare();
    for (const orderId of ['order-a', 'order-c'] as const) {
      const { state, effects } = step(before, { type: 'SELECT_ORDER', orderId });
      expect(effects).toEqual(lifecycle === 'ACTIVE' ? stopped : []);
      expect(state).toMatchObject({ lifecycle: 'READY', layoutId: 'artic-4', orderId, outputs: idle,
        nextTimerSequence: before.nextTimerSequence, nextEventSequence: 3 });
      expect(state.doorStates).toEqual({ DOOR_1: 'CLOSED', DOOR_2: 'CLOSED', DOOR_3: 'CLOSED', DOOR_4: 'CLOSED' });
      expect(state.events.map(e => e.type)).toEqual(['DEMO_INITIALIZED', 'ORDER_SELECTED']);
      expect([state.selectedBindingId, state.activeDirection, state.pendingTimer]).toEqual([undefined, undefined, undefined]);
    }
  });
}

it.each(['order-c-normal', 'order-c-priority-area'] as const)('rejects boarding for %s even on a direct call', bindingId => {
  const before = select(init(), bindingId);
  const result = step(before, { type: 'PRESS_TRIGGER', direction: 'boarding' });
  expect(result.feedback).toMatch(/\S/);
  expect(result.effects).toEqual([]);
  expect(result.state).toBe(before);
});

it('replaces SELECTED and clears ACTIVE atomically without losing door history', () => {
  const first = select(withDoor(init()));
  const selected = select(first, 'order-c-stroller');
  expect(selected).toMatchObject({ selectedBindingId: 'order-c-stroller', lifecycle: 'SELECTED', outputs: idle });
  const active = step(selected, { type: 'PRESS_TRIGGER', direction: 'boarding' }).state;
  for (const input of [{ type: 'RESET_FUNCTION' }, { type: 'SELECT_REQUEST', bindingId: 'order-c-normal' }] as const) {
    const { state, effects } = step(active, input);
    expect(effects).toEqual(stopped);
    const reset = input.type === 'RESET_FUNCTION';
    expect(state).toMatchObject({ lifecycle: 'SELECTED', outputs: idle,
      selectedBindingId: reset ? 'order-c-stroller' : 'order-c-normal' });
    expect(state.doorStates).toEqual(active.doorStates);
    expect(state.activeDirection).toBeUndefined();
    expect(state.pendingTimer).toBeUndefined();
    expect(state.events.slice(0, active.events.length)).toEqual(active.events);
    expect(state.events.slice(active.events.length).map(e => e.output ?? e.type)).toEqual([
      reset ? 'FUNCTION_RESET' : 'REQUEST_SELECTED', 'stopLamp', 'buzzer', 'clusterIndication', 'driverAlert',
    ]);
    expect(state.events.slice(active.events.length + 1).map(e => e.bindingId))
      .toEqual(Array(4).fill('order-c-stroller'));
    expect(Object.hasOwn(state, 'activeDirection')).toBe(false);
    expect(state.events.map(e => e.sequence)).toEqual(state.events.map((_, i) => i + 1));
    expect(step(state, { type: 'PRESS_TRIGGER', direction: 'alighting' }).state.activeDirection).toBe('alighting');
  }
});

it('only logs a selection when choosing or replacing an inactive request', () => {
  let before = withDoor(init());
  for (const bindingId of ['order-c-normal', 'order-c-wheelchair', 'order-c-stroller', 'order-c-priority-area'] as const) {
    const result = step(before, { type: 'SELECT_REQUEST', bindingId });
    expect(result.effects).toEqual([]);
    expect(result.feedback).toBeUndefined();
    expect(result.state.lifecycle).toBe('SELECTED');
    expect(result.state.doorStates).toEqual(before.doorStates);
    expect(result.state.outputs).toEqual(idle);
    expect(result.state.pendingTimer).toBeUndefined();
    expect(result.state.events.slice(before.events.length)).toEqual([
      expect.objectContaining({ type: 'REQUEST_SELECTED', bindingId }),
    ]);
    before = result.state;
  }
});
