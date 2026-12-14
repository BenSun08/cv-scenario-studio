import type { BindingId, Direction, DoorId, DoorState, DoorStates, LayoutId, OrderId, OutputState } from './types';

export type TimerToken = number;
export interface PendingTimer {
  readonly bindingId: BindingId;
  readonly timerToken: TimerToken;
}

export type RuntimeCommandInput =
  | { type: 'SELECT_LAYOUT'; layoutId: LayoutId }
  | { type: 'SELECT_ORDER'; orderId: OrderId }
  | { type: 'SELECT_REQUEST'; bindingId: BindingId }
  | { type: 'SET_DOOR_STATE'; doorId: DoorId; state: DoorState }
  | { type: 'PRESS_TRIGGER'; direction: Direction }
  | { type: 'RESET_FUNCTION' }
  | { type: 'RESET_DEMO' };

export type Command = RuntimeCommandInput | ({ type: 'BUZZER_TIMEOUT' } & PendingTimer);
export type RuntimeCommand = Command & { readonly elapsedMs: number };

export type RuntimeEffect =
  | ({ type: 'SCHEDULE_BUZZER_TIMEOUT'; delayMs: number } & PendingTimer)
  | { type: 'CANCEL_BUZZER_TIMEOUT'; timerToken: TimerToken }
  | { type: 'START_AUDIO' | 'STOP_AUDIO' };

export type EventType = 'DEMO_INITIALIZED' | 'LAYOUT_SELECTED' | 'ORDER_SELECTED' | 'REQUEST_SELECTED'
  | 'REQUEST_ACTIVATED' | 'DOOR_CHANGED' | 'FUNCTION_RESET' | 'OUTPUT_CHANGED' | 'BUZZER_TIMEOUT';

export interface SemanticEvent {
  readonly type: EventType;
  readonly sequence: number;
  readonly elapsedMs: number;
  readonly message: string;
  readonly layoutId: LayoutId;
  readonly orderId: OrderId;
  readonly previousLayoutId?: LayoutId;
  readonly bindingId?: BindingId;
  readonly direction?: Direction;
  readonly doorId?: DoorId;
  readonly doorState?: DoorState;
  readonly output?: keyof OutputState;
  readonly previous?: OutputState[keyof OutputState];
  readonly value?: OutputState[keyof OutputState];
  readonly timerToken?: TimerToken;
}

type RequestState =
  | { readonly lifecycle: 'READY'; readonly selectedBindingId?: never; readonly activeDirection?: never; readonly pendingTimer?: never }
  | { readonly lifecycle: 'SELECTED'; readonly selectedBindingId: BindingId; readonly activeDirection?: never; readonly pendingTimer?: never }
  | { readonly lifecycle: 'ACTIVE'; readonly selectedBindingId: BindingId; readonly activeDirection: Direction; readonly pendingTimer?: PendingTimer };

export type Lifecycle = RequestState['lifecycle'];
export type RuntimeState = RequestState & {
  readonly layoutId: LayoutId;
  readonly orderId: OrderId;
  readonly outputs: OutputState;
  readonly doorStates: DoorStates;
  readonly events: readonly SemanticEvent[];
  readonly nextEventSequence: number;
  readonly nextTimerSequence: number;
};

export interface ReducerResult {
  readonly state: RuntimeState;
  readonly effects: readonly RuntimeEffect[];
  readonly feedback?: string;
}
