import type { DoorId, VehicleLayout } from '../assets/vehicle-layout.ts';
export type { DoorId, DoorState, DoorStates, LayoutId, VehicleLayout } from '../assets/vehicle-layout.ts';

export type OrderId = 'order-a' | 'order-b' | 'order-c';
export type BindingId = `${OrderId}-${'normal' | 'wheelchair' | 'stroller' | 'priority-area'}`;
export type RequestKind = 'Normal' | 'Wheelchair' | 'Stroller' | 'PriorityArea';
export type Direction = 'boarding' | 'alighting';
export type Indication = 'NORMAL' | 'WHEELCHAIR' | 'STROLLER' | 'PRIORITY_AREA';
export type TriggerSignal = `INPUT_${Indication}_REQUEST`;
export type Switch = 'ON' | 'OFF';

export interface OutputState {
  readonly stopLamp: Switch;
  readonly buzzer: Switch;
  readonly clusterIndication: Indication | 'NONE';
  readonly driverAlert: `${Indication}_REQUEST` | 'NONE';
}

export interface OrderScenarioBinding {
  readonly id: BindingId;
  readonly orderId: OrderId;
  readonly requestKind: RequestKind;
  readonly triggerSignalId: TriggerSignal;
  readonly relatedDoorId: DoorId;
  readonly closedOutputs: OutputState;
  readonly openOutputs: OutputState;
  readonly buzzerDurationMs: number;
}

export interface Order {
  readonly id: OrderId;
  readonly displayName: string;
  readonly scenarioBindingIds: readonly BindingId[];
}

export interface M1Package {
  readonly orders: readonly Order[];
  readonly bindings: readonly OrderScenarioBinding[];
  readonly layouts: readonly VehicleLayout[];
  readonly directions: Readonly<Record<RequestKind, readonly Direction[]>>;
  readonly labels: Readonly<Record<RequestKind, string>>;
}
