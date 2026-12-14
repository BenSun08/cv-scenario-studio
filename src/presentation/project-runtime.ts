import { allowedPassengerDirections } from '../config/m1-package';
import type { Direction, LayoutId, M1Package, OutputState } from '../domain/types';
import type { RuntimeState } from '../domain/commands';

const captions: Record<LayoutId, readonly string[]> = {
  'solo-2': ['前门', '后门'],
  'solo-3': ['前门', '中门', '后门'],
  'artic-3': ['前节前门', '前节后门', '后节门'],
  'artic-4': ['前节前门', '前节后门', '后节前门', '后节后门'],
};
const directions = { boarding: '上车', alighting: '下车' };
const outputRows: readonly [keyof OutputState, string][] = [
  ['stopLamp', 'STOP_LAMP'], ['buzzer', 'BUZZER'],
  ['clusterIndication', 'CLUSTER_INDICATION'], ['driverAlert', 'DRIVER_ALERT'],
];

export function projectRuntime(pkg: M1Package, state: RuntimeState) {
  const { layoutId, orderId, lifecycle, activeDirection, outputs, events } = state;
  const layout = pkg.layouts.find(l => l.layoutId === layoutId)!;
  const order = pkg.orders.find(o => o.id === orderId)!;
  const doors = layout.sections.flatMap((s, index) => s.doors.map(d => ({
    ...d, section: index + 1, caption: captions[layoutId][d.number - 1]!,
    open: state.doorStates[d.id] === 'OPEN',
  })));
  const palette = order.scenarioBindingIds.map(id => {
    const { requestKind, triggerSignalId } = pkg.bindings.find(b => b.id === id)!;
    const selected = id === state.selectedBindingId;
    return {
      id, requestKind, triggerSignalId, label: pkg.labels[requestKind],
      selected, active: selected && lifecycle === 'ACTIVE',
    };
  });
  const selected = palette.find(item => item.selected);
  const allowed: readonly Direction[] = selected ? allowedPassengerDirections(pkg, selected.requestKind) : ['alighting'];
  const actions = allowed.map(direction => ({
    direction, label: directions[direction], enabled: lifecycle === 'SELECTED',
  }));
  const signals = [
    ...palette.map(p => ({ id: p.triggerSignalId, value: p.active ? 'ON' : 'OFF' })),
    ...doors.map(d => ({ id: d.id, value: state.doorStates[d.id]! })),
    ...outputRows.map(([key, id]) => ({ id, value: outputs[key] })),
  ];
  return {
    order, lifecycle, selected, palette, actions, direction: activeDirection,
    directionLabel: activeDirection && directions[activeDirection],
    vehicle: { layout, doors, length: layout.sections.at(-1)!.end },
    outputs, signals, events,
  };
}

export type PresentationModel = ReturnType<typeof projectRuntime>;
export type Vehicle = PresentationModel['vehicle'];
