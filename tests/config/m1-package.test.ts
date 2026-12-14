import { expect, it } from 'vitest';
import { allowedPassengerDirections, m1Package } from '../../src/config/m1-package';
import { assertValidPackage, validatePackage } from '../../src/config/validate-package';
import { activations, bindings, freeze } from '../fixtures/m1-expectations';

it('covers the complete matrix once and permits only the six actions per order', () => {
  const pkg = freeze(structuredClone(m1Package));
  expect(validatePackage(pkg)).toEqual([]);
  expect(assertValidPackage(pkg)).toBe(pkg);
  expect(pkg.orders.map(o => o.id)).toEqual(['order-a', 'order-b', 'order-c']);
  expect(pkg.bindings).toHaveLength(12);
  expect(activations).toHaveLength(18);
  for (const order of pkg.orders) {
    const expected = bindings.filter(b => b.orderId === order.id);
    expect(order.scenarioBindingIds).toEqual(expected.map(b => b.id));
    for (const { directions, ...row } of expected) {
      expect(pkg.bindings.find(b => b.id === row.id)).toEqual({
        ...row, relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      });
      expect(allowedPassengerDirections(pkg, row.requestKind)).toEqual(directions);
    }
  }
  expect(pkg.labels).toEqual({
    Normal: '普通乘客 / Normal', Wheelchair: '轮椅 / Wheelchair',
    Stroller: '婴儿车 / Stroller', PriorityArea: '优先区 / Priority Area',
  });
});
