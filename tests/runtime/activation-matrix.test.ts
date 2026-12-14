import { expect, it } from 'vitest';
import type { DoorId, DoorState } from '../../src/domain/types';
import { activations, idle, masks } from '../fixtures/m1-expectations';
import { init, select, step } from './helpers';

for (const { layoutId, mask, doors } of masks) {
  for (const { orderId, id, direction, closedOutputs, openOutputs } of activations) {
    it(`${layoutId} mask ${mask} · ${id} ${direction}`, () => {
      let state = init(orderId, layoutId);
      for (const [doorId, value] of Object.entries(doors)) {
        if (value === 'OPEN') {
          state = step(state, { type: 'SET_DOOR_STATE', doorId: doorId as DoorId, state: value as DoorState }).state;
        }
      }
      const selected = select(state, id);
      expect(selected).toMatchObject({ lifecycle: 'SELECTED', outputs: idle, selectedBindingId: id });
      expect(selected.pendingTimer).toBeUndefined();
      const { state: active, effects, feedback } = step(selected, { type: 'PRESS_TRIGGER', direction }, 42);
      const closed = doors.DOOR_2 === 'CLOSED';
      expect(feedback).toBeUndefined();
      expect(active).toMatchObject({ lifecycle: 'ACTIVE', layoutId, orderId, selectedBindingId: id, activeDirection: direction });
      expect(active.doorStates).toEqual(doors);
      expect(active.outputs).toEqual(closed ? closedOutputs : openOutputs);
      expect(active.pendingTimer).toEqual(closed ? { bindingId: id, timerToken: 1 } : undefined);
      expect(active.nextTimerSequence).toBe(closed ? 2 : 1);
      expect(effects).toEqual(closed ? [
        { type: 'SCHEDULE_BUZZER_TIMEOUT', bindingId: id, timerToken: 1, delayMs: 1500 },
        { type: 'START_AUDIO' },
      ] : []);
      const events = active.events.slice(selected.events.length);
      expect(events[0]).toMatchObject({ type: 'REQUEST_ACTIVATED', layoutId, orderId, bindingId: id, direction });
      expect(events.map(e => e.elapsedMs)).toEqual(events.map(() => 42));
      expect(events.slice(1).map(e => [e.type, e.output, e.previous, e.value])).toEqual([
        ['OUTPUT_CHANGED', 'stopLamp', 'OFF', 'ON'],
        ...(closed ? [['OUTPUT_CHANGED', 'buzzer', 'OFF', 'ON']] : []),
        ...(orderId !== 'order-a' ? [['OUTPUT_CHANGED', 'clusterIndication', 'NONE', closedOutputs.clusterIndication]] : []),
        ...(closed && orderId === 'order-c' ? [['OUTPUT_CHANGED', 'driverAlert', 'NONE', closedOutputs.driverAlert]] : []),
      ]);
    });
  }
}
