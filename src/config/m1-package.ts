import { layouts } from '../assets/vehicle-layout.ts';
import type { M1Package, OutputState, RequestKind } from '../domain/types.ts';

export function allowedPassengerDirections(pkg: M1Package, kind: RequestKind) {
  return pkg.directions[kind];
}

function outputs(buzzer: OutputState['buzzer'], clusterIndication: OutputState['clusterIndication'],
                 driverAlert: OutputState['driverAlert']): OutputState {
  return { stopLamp: 'ON', buzzer, clusterIndication, driverAlert };
}

export const m1Package: M1Package = {
  layouts,
  directions: {
    Normal: ['alighting'], Wheelchair: ['boarding', 'alighting'],
    Stroller: ['boarding', 'alighting'], PriorityArea: ['alighting'],
  },
  labels: {
    Normal: '普通乘客 / Normal', Wheelchair: '轮椅 / Wheelchair',
    Stroller: '婴儿车 / Stroller', PriorityArea: '优先区 / Priority Area',
  },
  orders: [
    { id: 'order-a', displayName: 'Order A',
      scenarioBindingIds: ['order-a-normal', 'order-a-wheelchair', 'order-a-stroller', 'order-a-priority-area'] },
    { id: 'order-b', displayName: 'Order B',
      scenarioBindingIds: ['order-b-normal', 'order-b-wheelchair', 'order-b-stroller', 'order-b-priority-area'] },
    { id: 'order-c', displayName: 'Order C',
      scenarioBindingIds: ['order-c-normal', 'order-c-wheelchair', 'order-c-stroller', 'order-c-priority-area'] },
  ],
  bindings: [
    {
      id: 'order-a-normal', orderId: 'order-a', requestKind: 'Normal',
      triggerSignalId: 'INPUT_NORMAL_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NONE', 'NONE'), openOutputs: outputs('OFF', 'NONE', 'NONE'),
    },
    {
      id: 'order-a-wheelchair', orderId: 'order-a', requestKind: 'Wheelchair',
      triggerSignalId: 'INPUT_WHEELCHAIR_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NONE', 'NONE'), openOutputs: outputs('OFF', 'NONE', 'NONE'),
    },
    {
      id: 'order-a-stroller', orderId: 'order-a', requestKind: 'Stroller',
      triggerSignalId: 'INPUT_STROLLER_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NONE', 'NONE'), openOutputs: outputs('OFF', 'NONE', 'NONE'),
    },
    {
      id: 'order-a-priority-area', orderId: 'order-a', requestKind: 'PriorityArea',
      triggerSignalId: 'INPUT_PRIORITY_AREA_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NONE', 'NONE'), openOutputs: outputs('OFF', 'NONE', 'NONE'),
    },
    {
      id: 'order-b-normal', orderId: 'order-b', requestKind: 'Normal',
      triggerSignalId: 'INPUT_NORMAL_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NORMAL', 'NONE'), openOutputs: outputs('OFF', 'NORMAL', 'NONE'),
    },
    {
      id: 'order-b-wheelchair', orderId: 'order-b', requestKind: 'Wheelchair',
      triggerSignalId: 'INPUT_WHEELCHAIR_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'WHEELCHAIR', 'NONE'), openOutputs: outputs('OFF', 'WHEELCHAIR', 'NONE'),
    },
    {
      id: 'order-b-stroller', orderId: 'order-b', requestKind: 'Stroller',
      triggerSignalId: 'INPUT_STROLLER_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'STROLLER', 'NONE'), openOutputs: outputs('OFF', 'STROLLER', 'NONE'),
    },
    {
      id: 'order-b-priority-area', orderId: 'order-b', requestKind: 'PriorityArea',
      triggerSignalId: 'INPUT_PRIORITY_AREA_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'PRIORITY_AREA', 'NONE'), openOutputs: outputs('OFF', 'PRIORITY_AREA', 'NONE'),
    },
    {
      id: 'order-c-normal', orderId: 'order-c', requestKind: 'Normal',
      triggerSignalId: 'INPUT_NORMAL_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'NORMAL', 'NORMAL_REQUEST'), openOutputs: outputs('OFF', 'NORMAL', 'NONE'),
    },
    {
      id: 'order-c-wheelchair', orderId: 'order-c', requestKind: 'Wheelchair',
      triggerSignalId: 'INPUT_WHEELCHAIR_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'WHEELCHAIR', 'WHEELCHAIR_REQUEST'),
      openOutputs: outputs('OFF', 'WHEELCHAIR', 'NONE'),
    },
    {
      id: 'order-c-stroller', orderId: 'order-c', requestKind: 'Stroller',
      triggerSignalId: 'INPUT_STROLLER_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'STROLLER', 'STROLLER_REQUEST'), openOutputs: outputs('OFF', 'STROLLER', 'NONE'),
    },
    {
      id: 'order-c-priority-area', orderId: 'order-c', requestKind: 'PriorityArea',
      triggerSignalId: 'INPUT_PRIORITY_AREA_REQUEST', relatedDoorId: 'DOOR_2', buzzerDurationMs: 1500,
      closedOutputs: outputs('ON', 'PRIORITY_AREA', 'PRIORITY_AREA_REQUEST'),
      openOutputs: outputs('OFF', 'PRIORITY_AREA', 'NONE'),
    },
  ],
};
