import { m1Package } from '../../src/config/m1-package';
import type { Command, RuntimeState } from '../../src/domain/commands';
import type { BindingId, Direction, LayoutId, OrderId } from '../../src/domain/types';
import { createInitialState, reduceRuntime } from '../../src/runtime/reducer';
import { freeze } from '../fixtures/m1-expectations';

export const pkg = freeze(structuredClone(m1Package));
export function init(order: OrderId = 'order-c', layout: LayoutId = 'solo-3') {
  return createInitialState(pkg, order, layout, 0, 1);
}
export function step(state: RuntimeState, input: Command, elapsedMs = 20) {
  return reduceRuntime(pkg, freeze(state), freeze({ ...input, elapsedMs }));
}

export function select(state: RuntimeState, bindingId: BindingId = 'order-c-wheelchair') {
  return step(state, { type: 'SELECT_REQUEST', bindingId }).state;
}
export function activate(state = init(), direction: Direction = 'alighting') {
  return step(select(state), { type: 'PRESS_TRIGGER', direction }).state;
}
