import { expect, it } from 'vitest';
import { projectRuntime } from '../../src/presentation/project-runtime';
import { activations, freeze, idle, masks } from '../fixtures/m1-expectations';
import { init, select, step, pkg } from '../runtime/helpers';
import type { DoorId } from '../../src/domain/types';

const labels = {
  Normal: '普通乘客 / Normal', Wheelchair: '轮椅 / Wheelchair',
  Stroller: '婴儿车 / Stroller', PriorityArea: '优先区 / Priority Area',
};
const doorLabels = {
  'solo-2': ['前门', '后门'], 'solo-3': ['前门', '中门', '后门'],
  'artic-3': ['前节前门', '前节后门', '后节门'],
  'artic-4': ['前节前门', '前节后门', '后节前门', '后节后门'],
};
const inputs = ['INPUT_NORMAL_REQUEST', 'INPUT_WHEELCHAIR_REQUEST', 'INPUT_STROLLER_REQUEST', 'INPUT_PRIORITY_AREA_REQUEST'];
const outputIds = ['STOP_LAMP', 'BUZZER', 'CLUSTER_INDICATION', 'DRIVER_ALERT'];

it('starts with idle instruments, an unselected palette, and no active input or action', () => {
  const state = freeze(init('order-a'));
  const p = projectRuntime(pkg, state);
  expect(p.order.displayName).toBe('Order A');
  expect(p.lifecycle).toBe('READY');
  expect(p.selected).toBeUndefined();
  expect(p.direction).toBeUndefined();
  expect(p.actions.every(a => !a.enabled)).toBe(true);
  expect(p.palette.every(item => !item.selected && !item.active)).toBe(true);
  expect(p.outputs).toEqual(idle);
  expect(p.events).toBe(state.events);
  expect(p.signals.slice(0, 4).map(row => row.value)).toEqual(['OFF', 'OFF', 'OFF', 'OFF']);
  expect(p.signals.slice(-4).map(row => row.value)).toEqual(['OFF', 'OFF', 'NONE', 'NONE']);
});

for (const row of activations) {
  it(`projects ${row.id} ${row.direction} with selection distinct from activation`, () => {
    const selected = freeze(select(init(row.orderId), row.id));
    const before = projectRuntime(pkg, selected);
    expect(before.order.id).toBe(row.orderId);
    expect(before.palette).toHaveLength(4);
    expect(before.selected?.requestKind).toBe(row.requestKind);
    expect(before.palette.filter(item => item.selected).map(x => x.id)).toEqual([row.id]);
    expect(before.palette.some(x => x.active)).toBe(false);
    const expectedActions = (enabled: boolean) => row.directions.map(direction => ({
      direction, label: direction === 'boarding' ? '上车' : '下车', enabled,
    }));
    expect(before.lifecycle).toBe('SELECTED');
    expect(before.selected?.label).toBe(labels[row.requestKind]);
    expect(before.actions).toEqual(expectedActions(true));
    expect(before.outputs).toEqual(idle);
    expect(before.signals.slice(0, 4).map(s => s.value)).toEqual(['OFF', 'OFF', 'OFF', 'OFF']);
    const state = freeze(step(selected, { type: 'PRESS_TRIGGER', direction: row.direction }).state);
    const active = projectRuntime(pkg, state);
    expect(active.lifecycle).toBe('ACTIVE');
    expect(active.selected?.label).toBe(labels[row.requestKind]);
    expect(active.actions).toEqual(expectedActions(false));
    expect(active.direction).toBe(row.direction);
    expect(active.directionLabel).toBe(row.direction === 'boarding' ? '上车' : '下车');
    expect(active.palette.filter(item => item.active).map(x => x.id)).toEqual([row.id]);
    expect(active.signals.filter(s => s.id.startsWith('INPUT_') && s.value === 'ON').map(s => s.id))
      .toEqual([row.triggerSignalId]);
    expect(active.outputs).toEqual(row.closedOutputs);
    expect(active.signals.slice(-4).map(s => s.value)).toEqual(Object.values(row.closedOutputs));
    expect(active.events).toBe(state.events);
  });
}

for (const { layoutId, doors, mask } of masks) {
  it(`shares exactly the installed apertures for ${layoutId} mask ${mask}`, () => {
    let state = select(init('order-c', layoutId));
    for (const [id, value] of Object.entries(doors)) {
      if (value === 'OPEN') state = step(state, { type: 'SET_DOOR_STATE', doorId: id as DoorId, state: value }).state;
    }
    const active = freeze(step(state, { type: 'PRESS_TRIGGER', direction: 'boarding' }).state);
    const before = structuredClone(active);
    const p = projectRuntime(pkg, active);
    expect(p.vehicle.layout.layoutId).toBe(layoutId);
    expect(p.vehicle.layout.sections).toHaveLength(layoutId.startsWith('artic') ? 2 : 1);
    expect(p.vehicle.doors.map(d => [d.id, d.open])).toEqual(Object.entries(doors).map(([id, value]) => [id, value === 'OPEN']));
    expect(p.vehicle.doors.map(d => d.section)).toEqual(
      Object.keys(doors).map((_, i) => layoutId.startsWith('artic') && i >= 2 ? 2 : 1));
    expect(p.vehicle.doors.map(d => d.caption)).toEqual(doorLabels[layoutId]);
    expect(p.signals.map(s => s.id)).toEqual([...inputs, ...Object.keys(doors), ...outputIds]);
    expect(p.signals.map(s => s.value)).toEqual([
      'OFF', 'ON', 'OFF', 'OFF', ...Object.values(doors), 'ON', mask & 2 ? 'OFF' : 'ON', 'WHEELCHAIR',
      mask & 2 ? 'NONE' : 'WHEELCHAIR_REQUEST',
    ]);
    expect(p.outputs).toEqual(active.outputs);
    expect(p.events).toBe(active.events);
    expect(active).toEqual(before);
  });
}

it('projects the post-timeout buzzer independently and drops hidden signals on a shorter layout', () => {
  const selected = select(init('order-c', 'artic-4'));
  const four = step(selected, { type: 'SET_DOOR_STATE', doorId: 'DOOR_4', state: 'OPEN' }).state;
  const active = step(four, { type: 'PRESS_TRIGGER', direction: 'alighting' }).state;
  const timedOut = step(active, { type: 'BUZZER_TIMEOUT', bindingId: 'order-c-wheelchair', timerToken: 1 }).state;
  const p = projectRuntime(pkg, freeze(timedOut));
  expect(p.signals.slice(-4).map(r => r.value)).toEqual(['ON', 'OFF', 'WHEELCHAIR', 'WHEELCHAIR_REQUEST']);
  expect(p.palette.filter(item => item.active).map(item => item.id)).toEqual(['order-c-wheelchair']);
  const reset = projectRuntime(pkg, freeze(step(timedOut, { type: 'RESET_FUNCTION' }).state));
  expect(reset.signals.filter(r => r.value === 'ON')).toEqual([]);
  expect(reset.vehicle.doors[3]!.open).toBe(true);
  expect(reset.directionLabel).toBeUndefined();
  const short = projectRuntime(pkg, freeze(step(timedOut, { type: 'SELECT_LAYOUT', layoutId: 'solo-2' }).state));
  expect(short.signals.map(r => r.id)).toEqual([...inputs, 'DOOR_1', 'DOOR_2', ...outputIds]);
  expect(short.signals.map(r => r.value)).toEqual(['OFF', 'OFF', 'OFF', 'OFF', 'CLOSED', 'CLOSED', 'OFF', 'OFF', 'NONE', 'NONE']);
  expect(short.selected).toBeUndefined();
  expect(short.events.map(e => e.type)).toEqual(['DEMO_INITIALIZED', 'LAYOUT_SELECTED']);
});
