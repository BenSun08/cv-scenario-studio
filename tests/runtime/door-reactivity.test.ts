import { expect, it } from 'vitest';
import { activate, init, step } from './helpers';
import type { RuntimeState } from '../../src/domain/commands';
import type { DoorId, DoorState } from '../../src/domain/types';
import { bindings } from '../fixtures/m1-expectations';

function setDoor(state: RuntimeState, doorId: DoorId, value: DoorState) {
  return step(state, { type: 'SET_DOOR_STATE', doorId, state: value }, 100);
}

const { closedOutputs, openOutputs } = bindings.find(row => row.id === 'order-c-wheelchair')!;
for (const binding of bindings) {
  it(binding.id + ' resolves its own open and closed maps on every related transition', () => {
    const open = setDoor(init(binding.orderId), 'DOOR_2', 'OPEN').state;
    const selected = step(open, { type: 'SELECT_REQUEST', bindingId: binding.id }).state;
    const result = step(selected, { type: 'PRESS_TRIGGER', direction: 'alighting' });
    expect(result.effects).toEqual([]);
    const closed = setDoor(result.state, 'DOOR_2', 'CLOSED');
    expect(closed.state.outputs).toEqual(binding.closedOutputs);
    expect(closed.state.pendingTimer).toEqual({ bindingId: binding.id, timerToken: 1 });
    const reopened = setDoor(closed.state, 'DOOR_2', 'OPEN');
    expect(reopened.state.outputs).toEqual(binding.openOutputs);
    expect(reopened.effects).toEqual([{ type: 'CANCEL_BUZZER_TIMEOUT', timerToken: 1 }, { type: 'STOP_AUDIO' }]);
    expect(reopened.state.events.slice(closed.state.events.length).map(e => e.output ?? e.type)).toEqual(
      binding.orderId === 'order-c' ? ['DOOR_CHANGED', 'buzzer', 'driverAlert'] : ['DOOR_CHANGED', 'buzzer'],
    );
  });
}

const expired = { ...closedOutputs, buzzer: 'OFF' };
const late = { type: 'BUZZER_TIMEOUT', bindingId: 'order-c-wheelchair', timerToken: 1 } as const;

for (const [layout, unrelated] of [
  ['solo-2', ['DOOR_1']], ['solo-3', ['DOOR_1', 'DOOR_3']],
  ['artic-3', ['DOOR_1', 'DOOR_3']], ['artic-4', ['DOOR_1', 'DOOR_3', 'DOOR_4']],
] as const) {
  it(layout + ' responds only to Door 2 and turns off only the matching buzzer on expiry', () => {
    let active = activate(init('order-c', layout), 'boarding');
    for (const door of unrelated) {
      const result = setDoor(active, door, 'OPEN');
      expect(result.effects).toEqual([]);
      expect(result.state.outputs).toEqual(closedOutputs);
      expect(result.state.pendingTimer).toBe(active.pendingTimer);
      expect(result.state.events.slice(active.events.length)).toEqual([
        expect.objectContaining({ type: 'DOOR_CHANGED', doorId: door, doorState: 'OPEN' }),
      ]);
      active = result.state;
    }
    const open = setDoor(active, 'DOOR_2', 'OPEN');
    expect(open.state.outputs).toEqual(openOutputs);
    expect(open.state.pendingTimer).toBeUndefined();
    expect(open.effects).toEqual([{ type: 'CANCEL_BUZZER_TIMEOUT', timerToken: 1 }, { type: 'STOP_AUDIO' }]);
    expect(open.state.events.slice(-3).map(e => e.output ?? e.type)).toEqual(['DOOR_CHANGED', 'buzzer', 'driverAlert']);
    const closed = setDoor(open.state, 'DOOR_2', 'CLOSED');
    expect(closed.state.outputs).toEqual(closedOutputs);
    expect(closed.state.activeDirection).toBe('boarding');
    expect(closed.effects).toEqual([
      { type: 'SCHEDULE_BUZZER_TIMEOUT', timerToken: 2, bindingId: 'order-c-wheelchair', delayMs: 1500 },
      { type: 'START_AUDIO' },
    ]);
    expect(step(closed.state, late).state).toBe(closed.state);
    const timeout = step(closed.state, { ...late, timerToken: 2 }, 1600);
    expect(timeout.state.outputs).toEqual(expired);
    expect(timeout.state.lifecycle).toBe('ACTIVE');
    expect(timeout.state.pendingTimer).toBeUndefined();
    expect(timeout.state.activeDirection).toBe('boarding');
    expect(timeout.effects).toEqual([{ type: 'STOP_AUDIO' }]);
    expect(timeout.state.events.slice(closed.state.events.length).map(e => e.output ?? e.type)).toEqual([
      'BUZZER_TIMEOUT', 'buzzer',
    ]);
    expect(step(timeout.state, { ...late, timerToken: 2 }).state).toBe(timeout.state);
    for (const door of unrelated) {
      const result = setDoor(timeout.state, door, 'CLOSED');
      expect(result.state.outputs).toEqual(expired);
      expect(result.effects).toEqual([]);
    }
    const reopened = setDoor(timeout.state, 'DOOR_2', 'OPEN');
    expect(reopened.effects).toEqual([]);
    expect(reopened.state.events.slice(timeout.state.events.length).map(e => e.output ?? e.type))
      .toEqual(['DOOR_CHANGED', 'driverAlert']);
    const restarted = setDoor(reopened.state, 'DOOR_2', 'CLOSED');
    expect(restarted.state.pendingTimer?.timerToken).toBe(3);
    expect(restarted.state.outputs).toEqual(closedOutputs);
  });
}

it('rejects stale tokens, wrong owners and same-binding callbacks across every reset path', () => {
  const active = activate();
  for (const input of [
    { type: 'RESET_DEMO' }, { type: 'RESET_FUNCTION' }, { type: 'SELECT_ORDER', orderId: 'order-c' },
    { type: 'SELECT_LAYOUT', layoutId: 'artic-3' }, { type: 'SELECT_REQUEST', bindingId: 'order-c-normal' },
  ] as const) {
    const cleared = step(active, input).state;
    expect(step(cleared, late).state).toBe(cleared);
    const current = activate(cleared);
    expect(current.pendingTimer).toEqual({ bindingId: 'order-c-wheelchair', timerToken: 2 });
    for (const command of [late, { ...late, bindingId: 'order-a-normal', timerToken: 2 }] as const) {
      const result = step(current, command);
      expect(result.state).toBe(current);
      expect(result.effects).toEqual([]);
      expect(result.feedback).toBeUndefined();
      expect(result.state.outputs.buzzer).toBe('ON');
    }
  }
});
