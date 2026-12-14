import type { RuntimeState, SemanticEvent } from '../domain/commands';

export type EventDetail = Omit<SemanticEvent, 'layoutId' | 'orderId' | 'elapsedMs' | 'sequence'>;

const outputOrder = ['stopLamp', 'buzzer', 'clusterIndication', 'driverAlert'] as const;
const outputNames = { stopLamp: 'STOP', buzzer: 'Buzzer', clusterIndication: 'Cluster', driverAlert: 'Driver Alert' };

export function record(state: RuntimeState, elapsedMs: number, action: EventDetail,
                       before: RuntimeState = state): RuntimeState {
  const { orderId, layoutId } = state;
  let sequence = state.nextEventSequence;
  const events = [...state.events];
  function append(detail: EventDetail) {
    events.push({ ...detail, orderId, layoutId, elapsedMs, sequence: sequence++ });
  }
  append(action);
  for (const output of outputOrder) {
    const previous = before.outputs[output];
    const value = state.outputs[output];
    if (value !== previous) {
      append({
        type: 'OUTPUT_CHANGED', output, previous, value,
        bindingId: state.lifecycle === 'ACTIVE' ? state.selectedBindingId : before.selectedBindingId,
        message: `${outputNames[output]} · ${previous} → ${value}`,
      });
    }
  }
  return { ...state, events, nextEventSequence: sequence };
}
