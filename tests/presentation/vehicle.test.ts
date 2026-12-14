import { expect, it } from 'vitest';
import type { DoorId } from '../../src/domain/types';
import type { RuntimeState } from '../../src/domain/commands';
import { projectRuntime } from '../../src/presentation/project-runtime';
import { init, pkg, step } from '../runtime/helpers';

const cases = [
  ['solo-2', [[1, 2]]],
  ['solo-3', [[1, 2, 3]]],
  ['artic-3', [[1, 2], [3]]],
  ['artic-4', [[1, 2], [3, 4]]],
] as const;

function vehicle(state: RuntimeState) { return projectRuntime(pkg, state).vehicle; }
function toggle(state: RuntimeState, n: number) {
  const doorId = ('DOOR_' + n) as DoorId;
  return step(state, { type: 'SET_DOOR_STATE', doorId, state: state.doorStates[doorId] === 'OPEN' ? 'CLOSED' : 'OPEN' }).state;
}

it('starts with the single-section three-door vehicle and offers exactly four presets', () => {
  expect(vehicle(init()).layout.layoutId).toBe('solo-3');
  expect(pkg.layouts.map(layout => layout.layoutId)).toEqual(cases.map(([id]) => id));
});

for (const [id, sections] of cases) {
  const numbers = sections.flat();
  for (let mask = 0; mask < 2 ** numbers.length; mask++) {
    it(`${id} independently displays door mask ${mask.toString(2)}`, () => {
      const start = init('order-a', id);
      expect(vehicle(start).layout.sections.map(section => section.doors.map(d => d.number))).toEqual(sections);
      let state = start;
      for (const n of numbers) {
        if (mask & (1 << (n - 1))) state = toggle(state, n);
      }
      const current = vehicle(state);
      expect(current.doors.map(d => [d.id, d.open])).toEqual(
        numbers.map(n => [`DOOR_${n}`, !!(mask & (1 << (n - 1)))]),
      );
      expect(vehicle(start).doors.every(d => !d.open)).toBe(true);
      expect(step(state, { type: 'SELECT_LAYOUT', layoutId: id }).state).toBe(state);
      expect(toggle(state, numbers.length + 1)).toBe(state);
      for (const d of current.doors) {
        expect(vehicle(toggle(toggle(state, d.number), d.number))).toEqual(current);
      }
    });
  }
}

it('discards open and absent doors when changing vehicles', () => {
  const four = toggle(toggle(init('order-a', 'artic-4'), 4), 2);
  const next = step(four, { type: 'SELECT_LAYOUT', layoutId: 'solo-2' }).state;
  expect(vehicle(next).doors.map(d => [d.number, d.open])).toEqual([[1, false], [2, false]]);
  expect(vehicle(step(next, { type: 'SELECT_LAYOUT', layoutId: 'artic-4' }).state).doors.every(d => !d.open)).toBe(true);
});
