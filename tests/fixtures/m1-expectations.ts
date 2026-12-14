// Hand-entered from REQ-03/04/23. This fixture does not load the product package or any resolver.
const layouts = [
  ['solo-2', 2], ['solo-3', 3], ['artic-3', 3], ['artic-4', 4],
] as const;
export const masks = layouts.flatMap(([layoutId, count]) =>
  Array.from({ length: 2 ** count }, (_, mask) => ({
    layoutId, mask,
    doors: Object.fromEntries(Array.from({ length: count }, (_, n) =>
      [`DOOR_${n + 1}`, mask & (1 << n) ? 'OPEN' : 'CLOSED'])),
  })),
);

const rows = [
  ['order-a', 'order-a-normal', 'Normal', 'INPUT_NORMAL_REQUEST', 'NONE', 'NONE'],
  ['order-a', 'order-a-wheelchair', 'Wheelchair', 'INPUT_WHEELCHAIR_REQUEST', 'NONE', 'NONE'],
  ['order-a', 'order-a-stroller', 'Stroller', 'INPUT_STROLLER_REQUEST', 'NONE', 'NONE'],
  ['order-a', 'order-a-priority-area', 'PriorityArea', 'INPUT_PRIORITY_AREA_REQUEST', 'NONE', 'NONE'],
  ['order-b', 'order-b-normal', 'Normal', 'INPUT_NORMAL_REQUEST', 'NORMAL', 'NONE'],
  ['order-b', 'order-b-wheelchair', 'Wheelchair', 'INPUT_WHEELCHAIR_REQUEST', 'WHEELCHAIR', 'NONE'],
  ['order-b', 'order-b-stroller', 'Stroller', 'INPUT_STROLLER_REQUEST', 'STROLLER', 'NONE'],
  ['order-b', 'order-b-priority-area', 'PriorityArea', 'INPUT_PRIORITY_AREA_REQUEST', 'PRIORITY_AREA', 'NONE'],
  ['order-c', 'order-c-normal', 'Normal', 'INPUT_NORMAL_REQUEST', 'NORMAL', 'NORMAL_REQUEST'],
  ['order-c', 'order-c-wheelchair', 'Wheelchair', 'INPUT_WHEELCHAIR_REQUEST', 'WHEELCHAIR', 'WHEELCHAIR_REQUEST'],
  ['order-c', 'order-c-stroller', 'Stroller', 'INPUT_STROLLER_REQUEST', 'STROLLER', 'STROLLER_REQUEST'],
  ['order-c', 'order-c-priority-area', 'PriorityArea', 'INPUT_PRIORITY_AREA_REQUEST', 'PRIORITY_AREA', 'PRIORITY_AREA_REQUEST'],
] as const;
const permitted = {
  Normal: ['alighting'], Wheelchair: ['boarding', 'alighting'],
  Stroller: ['boarding', 'alighting'], PriorityArea: ['alighting'],
} as const;

export const bindings = rows.map(([orderId, id, requestKind, triggerSignalId, clusterIndication, driverAlert]) => ({
  orderId, id, requestKind, triggerSignalId, directions: permitted[requestKind],
  closedOutputs: { stopLamp: 'ON', buzzer: 'ON', clusterIndication, driverAlert },
  openOutputs: { stopLamp: 'ON', buzzer: 'OFF', clusterIndication, driverAlert: 'NONE' },
}));
export const activations = bindings.flatMap(binding =>
  binding.directions.map(direction => ({ ...binding, direction })),
);
export const idle = { stopLamp: 'OFF', buzzer: 'OFF', clusterIndication: 'NONE', driverAlert: 'NONE' };

export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const nested of Object.values(value)) freeze(nested);
  }
  return value;
}
