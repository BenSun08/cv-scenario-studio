import { allowedPassengerDirections } from '../config/m1-package';
import type { ReducerResult, RuntimeCommand, RuntimeEffect, RuntimeState } from '../domain/commands';
import type { Direction, LayoutId, M1Package, OrderId, OrderScenarioBinding, OutputState } from '../domain/types';
import { record, type EventDetail } from './events';

const idle: OutputState = { stopLamp: 'OFF', buzzer: 'OFF', clusterIndication: 'NONE', driverAlert: 'NONE' };

export function createInitialState(pkg: M1Package, orderId: OrderId, layoutId: LayoutId,
                                   elapsedMs: number, nextTimerSequence: number, reset = false): RuntimeState {
  const layout = pkg.layouts.find(l => l.layoutId === layoutId);
  const order = pkg.orders.find(o => o.id === orderId);
  if (!layout || !order) throw new Error('Unknown order or layout');
  return record({
    layoutId, orderId, lifecycle: 'READY', doorStates: { ...layout.initialDoorStates },
    outputs: idle, events: [], nextEventSequence: 1, nextTimerSequence,
  }, elapsedMs, {
    type: 'DEMO_INITIALIZED',
    message: `${reset ? '演示复位' : '初始化'} · ${order.displayName} · ${layout.displayName}`,
  });
}

function cancel(state: RuntimeState): RuntimeEffect[] {
  return state.pendingTimer
    ? [{ type: 'CANCEL_BUZZER_TIMEOUT', timerToken: state.pendingTimer.timerToken }, { type: 'STOP_AUDIO' }]
    : [];
}

// Only activation and changes of the related door may start a new interval.
function resolveRequest(state: RuntimeState, binding: OrderScenarioBinding, direction: Direction,
                        elapsedMs: number, action: EventDetail): ReducerResult {
  const open = state.doorStates[binding.relatedDoorId] === 'OPEN';
  const outputs = open ? binding.openOutputs : binding.closedOutputs;
  const effects = cancel(state);
  let nextTimerSequence = state.nextTimerSequence;
  const pendingTimer = outputs.buzzer === 'ON'
    ? { bindingId: binding.id, timerToken: nextTimerSequence++ }
    : undefined;
  if (pendingTimer) {
    effects.push({ type: 'SCHEDULE_BUZZER_TIMEOUT', ...pendingTimer, delayMs: binding.buzzerDurationMs },
      { type: 'START_AUDIO' });
  }
  const next: RuntimeState = {
    ...state, lifecycle: 'ACTIVE', selectedBindingId: binding.id, activeDirection: direction,
    outputs, nextTimerSequence, pendingTimer,
  };
  return { state: record(next, elapsedMs, action, state), effects };
}

export function reduceRuntime(pkg: M1Package, state: RuntimeState, command: RuntimeCommand): ReducerResult {
  const { elapsedMs } = command;
  const unchanged = (feedback?: string): ReducerResult => ({ state, effects: [], feedback });
  const initialize = (order: OrderId, layout: LayoutId) =>
    createInitialState(pkg, order, layout, elapsedMs, state.nextTimerSequence, command.type === 'RESET_DEMO');

  switch (command.type) {
    case 'SELECT_LAYOUT': {
      const layout = pkg.layouts.find(l => l.layoutId === command.layoutId);
      if (!layout) return unchanged('车型不存在，请选择已配置的车型。');
      if (layout.layoutId === state.layoutId) return unchanged();
      const next = initialize(state.orderId, layout.layoutId);
      return {
        state: record(next, elapsedMs, {
          type: 'LAYOUT_SELECTED', previousLayoutId: state.layoutId,
          message: `车型 · ${state.layoutId} → ${layout.layoutId}`,
        }), effects: cancel(state),
      };
    }
    case 'SELECT_ORDER': {
      const order = pkg.orders.find(o => o.id === command.orderId);
      if (!order) return unchanged('订单不存在，请选择 Order A、B 或 C。');
      const next = initialize(order.id, state.layoutId);
      return {
        state: record(next, elapsedMs, { type: 'ORDER_SELECTED', message: '已选择 ' + order.displayName }),
        effects: cancel(state),
      };
    }
    case 'RESET_DEMO':
      return { state: initialize(state.orderId, state.layoutId), effects: cancel(state) };

    case 'SELECT_REQUEST':
    case 'RESET_FUNCTION': {
      const reset = command.type === 'RESET_FUNCTION';
      if (reset && state.lifecycle !== 'ACTIVE') return unchanged();
      const id = reset ? state.selectedBindingId : command.bindingId;
      const binding = pkg.bindings.find(b => b.id === id && b.orderId === state.orderId);
      if (!binding) return unchanged('当前订单没有这项乘客请求。');
      if (!reset && state.selectedBindingId === binding.id) return unchanged();
      const { activeDirection: _direction, pendingTimer: _timer, ...retained } = state;
      const next: RuntimeState = {
        ...retained, lifecycle: 'SELECTED', selectedBindingId: binding.id, outputs: idle,
      };
      return {
        state: record(next, elapsedMs, {
          type: reset ? 'FUNCTION_RESET' : 'REQUEST_SELECTED', bindingId: binding.id,
          message: (reset ? '功能复位 · ' : '选择 · ') + pkg.labels[binding.requestKind],
        }, state),
        effects: cancel(state),
      };
    }
    case 'PRESS_TRIGGER': {
      if (state.lifecycle === 'READY') return unchanged('请先选择乘客类型。');
      if (state.lifecycle === 'ACTIVE') return unchanged('已有活动请求，请先功能复位或切换乘客类型。');
      const binding = pkg.bindings.find(b => b.id === state.selectedBindingId)!;
      const { direction } = command;
      if (!allowedPassengerDirections(pkg, binding.requestKind).includes(direction)) {
        return unchanged('该乘客类型不支持此方向。');
      }
      return resolveRequest(state, binding, direction, elapsedMs, {
        type: 'REQUEST_ACTIVATED', bindingId: binding.id, direction,
        message: `激活 · ${pkg.labels[binding.requestKind]} · ${direction === 'boarding' ? '上车' : '下车'}`,
      });
    }
    case 'SET_DOOR_STATE': {
      const { doorId, state: doorState } = command;
      if (typeof doorId !== 'string' || !Object.hasOwn(state.doorStates, doorId)) {
        return unchanged('当前车型未安装该车门。');
      }
      if (doorState !== 'OPEN' && doorState !== 'CLOSED') return unchanged('车门仅支持 OPEN 或 CLOSED。');
      if (doorState === state.doorStates[doorId]) return unchanged();
      const next: RuntimeState = { ...state, doorStates: { ...state.doorStates, [doorId]: doorState } };
      const action: EventDetail = { type: 'DOOR_CHANGED', doorId, doorState, message: `${doorId} · ${doorState}` };
      if (state.lifecycle === 'ACTIVE') {
        const binding = pkg.bindings.find(b => b.id === state.selectedBindingId)!;
        if (binding.relatedDoorId === doorId) {
          return resolveRequest(next, binding, state.activeDirection, elapsedMs, { ...action, bindingId: binding.id });
        }
      }
      return { state: record(next, elapsedMs, action), effects: [] };
    }
    case 'BUZZER_TIMEOUT': {
      const timer = state.pendingTimer;
      if (!timer || timer.bindingId !== command.bindingId || timer.timerToken !== command.timerToken) return unchanged();
      const next: RuntimeState = { ...state, pendingTimer: undefined, outputs: { ...state.outputs, buzzer: 'OFF' } };
      return {
        state: record(next, elapsedMs, {
          type: 'BUZZER_TIMEOUT', ...timer, message: '蜂鸣器计时结束 · 1.5 s',
        }, state),
        effects: [{ type: 'STOP_AUDIO' }],
      };
    }
    default:
      return unchanged('不支持的操作。');
  }
}
