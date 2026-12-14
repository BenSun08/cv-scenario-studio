import { expect, it } from 'vitest';
import { changeLayout, createVehicle, layouts, toggleDoor } from '../../src/visual/vehicle';

const cases = [
  ['solo-2', [[1, 2]]],
  ['solo-3', [[1, 2, 3]]],
  ['artic-3', [[1, 2], [3]]],
  ['artic-4', [[1, 2], [3, 4]]],
] as const;

it('starts with the single-section three-door vehicle and offers exactly four presets', () => {
  expect(createVehicle().layout.layoutId).toBe('solo-3');
  expect(layouts.map(layout => layout.layoutId)).toEqual(cases.map(([id]) => id));
});

for (const [id, sections] of cases) {
  const numbers = sections.flat();
  for (let mask = 0; mask < 2 ** numbers.length; mask++) {
    it(`${id} independently displays door mask ${mask.toString(2)}`, () => {
      const start = createVehicle(id);
      expect(start.layout.sections.map(section => section.doors.map(d => d.number))).toEqual(sections);
      let current = start;
      for (const n of numbers) {
        if (mask & (1 << (n - 1))) current = toggleDoor(current, n);
      }
      expect(current.doors.map(d => [d.id, d.open])).toEqual(
        numbers.map(n => [`DOOR_${n}`, !!(mask & (1 << (n - 1)))]),
      );
      expect(start.doors.every(d => !d.open)).toBe(true);
      expect(changeLayout(current, id)).toBe(current);
      expect(toggleDoor(current, numbers.length + 1)).toBe(current);
      for (const d of current.doors) {
        expect(toggleDoor(toggleDoor(current, d.number), d.number)).toEqual(current);
      }
    });
  }
}

it('discards open and absent doors when changing vehicles', () => {
  const next = changeLayout(toggleDoor(toggleDoor(createVehicle('artic-4'), 4), 2), 'solo-2');
  expect(next.doors.map(d => [d.number, d.open])).toEqual([[1, false], [2, false]]);
  expect(changeLayout(next, 'artic-4').doors.every(d => !d.open)).toBe(true);
});
