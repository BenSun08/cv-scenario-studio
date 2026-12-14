import type { TimerToken } from '../domain/commands';

// Match browser timer semantics. A callback can run only after schedule returns.
// Registration and cancellation must never synchronously re-enter the controller
// (dispatch, mute, or dispose) while it is applying a command's effects.
export interface TimerAdapter {
  schedule(token: TimerToken, delayMs: number, callback: () => void): void;
  cancel(token: TimerToken): void;
  cancelAll(): void;
}

export function createTimerAdapter(): TimerAdapter {
  const handles = new Map<TimerToken, ReturnType<typeof setTimeout>>();
  function cancel(token: TimerToken) {
    const handle = handles.get(token);
    if (handle !== undefined) {
      clearTimeout(handle);
      handles.delete(token);
    }
  }
  return {
    schedule(token, delayMs, callback) {
      cancel(token);
      const handle = setTimeout(() => {
        if (handles.get(token) !== handle) return;
        handles.delete(token);
        callback();
      }, delayMs);
      handles.set(token, handle);
    },
    cancel,
    cancelAll() { for (const token of handles.keys()) cancel(token); },
  };
}
