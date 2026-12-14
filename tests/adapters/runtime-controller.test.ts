import { expect, it, vi } from 'vitest';
import { createRuntimeController, type RuntimeController } from '../../src/adapters/runtime-controller';
import type { AudioAdapter } from '../../src/adapters/audio-adapter';
import type { TimerAdapter } from '../../src/adapters/timer-adapter';
import { deferred } from './deferred';
import { pkg } from '../runtime/helpers';

function setup(stopFault = false) {
  let now = 100;
  let controller: RuntimeController;
  const pending = new Map<number, () => void>();
  const callbacks: (() => void)[] = [];
  const effects: string[] = [];
  const timer: TimerAdapter = {
    schedule(token, delay, fire) {
      effects.push(`set ${token} ${delay} ${controller.getSnapshot().state.outputs.buzzer}`);
      pending.set(token, fire);
      callbacks.push(fire);
    },
    cancel(token) { effects.push('cancel ' + token); pending.delete(token); },
    cancelAll() { effects.push('cancel all'); pending.clear(); },
  };
  const play = vi.fn<AudioAdapter['play']>().mockResolvedValue('Available');
  const audio: AudioAdapter = { play, stop: () => {
    effects.push('stop');
    if (stopFault) throw new Error('cannot pause');
  } };
  controller = createRuntimeController(pkg, { now: () => now, timer, audio });
  const dispatch = controller.dispatch;
  const activate = () => {
    dispatch({ type: 'SELECT_REQUEST', bindingId: 'order-a-normal' });
    dispatch({ type: 'PRESS_TRIGGER', direction: 'alighting' });
  };
  const advance = (value: number) => { now = value; };
  return { controller, ...controller, dispatch, activate, advance, pending, callbacks, effects, play };
}

it('publishes stable snapshots, stamps monotonic times and keeps UI feedback separate', () => {
  const { subscribe, dispatch, advance, getSnapshot, effects } = setup();
  const before = getSnapshot();
  expect(before).toBe(getSnapshot());
  expect(before).toMatchObject({ state: { orderId: 'order-a', layoutId: 'solo-3', lifecycle: 'READY' },
    audioAvailability: 'NotAttempted', muted: false });
  expect(Object.isFrozen(before)).toBe(true);
  const listener = vi.fn();
  const off = subscribe(listener);
  dispatch({ type: 'RESET_FUNCTION' });
  expect(getSnapshot()).toBe(before);
  dispatch({ type: 'PRESS_TRIGGER', direction: 'alighting' });
  expect(getSnapshot().state).toBe(before.state);
  expect(getSnapshot().feedback).toMatch(/选择/);
  expect(getSnapshot().revision).toBeGreaterThan(before.revision);
  expect(listener).toHaveBeenCalledTimes(1);
  advance(155.7);
  dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_1', state: 'OPEN' });
  expect(getSnapshot().feedback).toBeUndefined();
  advance(140);
  dispatch({ type: 'RESET_DEMO' });
  expect(getSnapshot().state.events.map(e => [e.sequence, e.elapsedMs])).toEqual([[1, 55]]);
  off();
  advance(200);
  dispatch({ type: 'SELECT_REQUEST', bindingId: 'order-a-normal' });
  expect(getSnapshot().state.events.at(-1)!.elapsedMs).toBe(100);
  expect(listener).toHaveBeenCalledTimes(3);
  expect(effects).toEqual([]);
});

it('commits before effects, cannot spoof timeout via UI, and rejects cancelled same-owner callbacks', async () => {
  const { dispatch, activate, pending, effects, callbacks, play, getSnapshot } = setup();
  activate();
  await Promise.resolve();
  expect(effects).toEqual(['set 1 1500 ON']);
  expect(getSnapshot().audioAvailability).toBe('Available');
  const before = getSnapshot().state;
  // @ts-expect-error The public entry point rejects internal callbacks even from untyped callers.
  dispatch({ type: 'BUZZER_TIMEOUT', bindingId: 'order-a-normal', timerToken: 1 });
  expect(getSnapshot().state).toBe(before);
  expect(play).toHaveBeenCalledTimes(1);
  dispatch({ type: 'RESET_DEMO' });
  activate();
  expect(effects).toEqual(['set 1 1500 ON', 'cancel 1', 'stop', 'set 2 1500 ON']);
  expect([...pending.keys()]).toEqual([2]);
  const live = getSnapshot();
  callbacks[0]!();
  expect(getSnapshot()).toBe(live);
  expect(getSnapshot().state.outputs.buzzer).toBe('ON');
  callbacks[1]!();
  expect(getSnapshot().state.outputs.buzzer).toBe('OFF');
  expect(effects.at(-1)).toBe('stop');
  expect(play).toHaveBeenCalledTimes(2);
});

it('retains the logical deadline on mute, unmute, door 1 and repeated selection', async () => {
  const { setMuted, dispatch, activate, getSnapshot, effects, play, callbacks } = setup();
  activate();
  await Promise.resolve();
  const before = getSnapshot().state;
  setMuted(true);
  setMuted(true);
  expect(getSnapshot().state).toBe(before);
  expect(getSnapshot().audioAvailability).toBe('Muted');
  expect(effects).toEqual(['set 1 1500 ON', 'stop']);
  setMuted(false);
  setMuted(false);
  expect(play).toHaveBeenCalledTimes(2);
  dispatch({ type: 'SELECT_REQUEST', bindingId: 'order-a-normal' });
  dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_1', state: 'OPEN' });
  expect(getSnapshot().state.pendingTimer).toBe(before.pendingTimer);
  expect(effects).toEqual(['set 1 1500 ON', 'stop']);
  callbacks[0]!();
  setMuted(true);
  setMuted(false);
  expect(play).toHaveBeenCalledTimes(2);
  expect(getSnapshot().state.outputs.buzzer).toBe('OFF');
  expect(getSnapshot().audioAvailability).toBe('Available');
});

it('persists mute across in-page initialization and never plays while muted', () => {
  const { setMuted, dispatch, activate, getSnapshot, play, pending } = setup();
  setMuted(true);
  activate();
  dispatch({ type: 'SELECT_LAYOUT', layoutId: 'solo-2' });
  activate();
  dispatch({ type: 'SELECT_ORDER', orderId: 'order-a' });
  activate();
  dispatch({ type: 'RESET_DEMO' });
  expect(getSnapshot()).toMatchObject({ muted: true, audioAvailability: 'Muted' });
  expect(play).not.toHaveBeenCalled();
  expect(pending.size).toBe(0);
  expect(getSnapshot().state.nextTimerSequence).toBe(4);
});

it('keeps domain state on playback failure and permits a fresh attempt on unmute', async () => {
  const { activate, getSnapshot, play, setMuted, dispatch } = setup();
  play.mockRejectedValueOnce(new Error('blocked'));
  activate();
  const active = getSnapshot().state;
  await vi.waitFor(() => expect(getSnapshot().audioAvailability).toBe('Blocked'));
  expect(getSnapshot().state).toBe(active);
  expect(active.outputs.buzzer).toBe('ON');
  setMuted(true);
  setMuted(false);
  await vi.waitFor(() => expect(getSnapshot().audioAvailability).toBe('Available'));
  expect(getSnapshot().state).toBe(active);
  dispatch({ type: 'RESET_DEMO' });
  expect(getSnapshot().audioAvailability).toBe('Available');
  play.mockImplementationOnce(() => { throw new Error('device missing'); });
  activate();
  expect(getSnapshot().state.outputs.buzzer).toBe('ON');
  await vi.waitFor(() => expect(getSnapshot().audioAvailability).toBe('Blocked'));
});

it('ignores late playback results and silent callbacks across stop, retry and disposal', async () => {
  const { subscribe, dispose, play, dispatch, getSnapshot, activate, pending, effects, callbacks, setMuted } = setup();
  const first = deferred<'Available' | 'Blocked'>();
  const second = deferred<'Available' | 'Blocked'>();
  const third = deferred<'Available' | 'Blocked'>();
  play.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockReturnValueOnce(third.promise);
  activate();
  dispatch({ type: 'RESET_FUNCTION' });
  activate();
  second.resolve('Blocked');
  await second.promise;
  expect(getSnapshot().audioAvailability).toBe('Blocked');
  first.resolve('Available');
  await first.promise;
  expect(getSnapshot().audioAvailability).toBe('Blocked');
  setMuted(true);
  setMuted(false);
  const prior = getSnapshot();
  const listener = vi.fn();
  subscribe(listener);
  dispose();
  dispose();
  expect(pending.size).toBe(0);
  expect(effects.slice(-2)).toEqual(['cancel all', 'stop']);
  const count = effects.length;
  third.resolve('Available');
  await third.promise;
  callbacks.forEach(callback => callback());
  dispatch({ type: 'RESET_DEMO' });
  setMuted(true);
  activate();
  expect(getSnapshot()).toBe(prior);
  expect(listener).not.toHaveBeenCalled();
  expect(effects).toHaveLength(count);
  expect(play).toHaveBeenCalledTimes(3);
});

it('keeps published state deeply immutable and ignores a play result after a muted reset', async () => {
  const { getSnapshot, activate, play, setMuted, dispatch } = setup();
  const attempt = deferred<'Available' | 'Blocked'>();
  play.mockReturnValueOnce(attempt.promise);
  activate();
  const state = getSnapshot().state;
  for (const item of [state, state.pendingTimer, state.outputs, state.doorStates, state.events, ...state.events]) {
    expect(Object.isFrozen(item)).toBe(true);
  }
  setMuted(true);
  dispatch({ type: 'RESET_DEMO' });
  attempt.resolve('Available');
  await attempt.promise;
  setMuted(false);
  expect(getSnapshot().audioAvailability).toBe('NotAttempted');
  expect(getSnapshot().state.lifecycle).toBe('READY');
  expect(play).toHaveBeenCalledTimes(1);
});

it('cancels playback before a replacement and preserves active output on UI rejection', () => {
  const { dispatch, activate, effects, play, getSnapshot } = setup();
  activate();
  const active = getSnapshot().state;
  dispatch({ type: 'PRESS_TRIGGER', direction: 'alighting' });
  expect(getSnapshot().state).toBe(active);
  expect(getSnapshot().feedback).toMatch(/复位/);
  dispatch({ type: 'SELECT_REQUEST', bindingId: 'order-a-stroller' });
  expect(getSnapshot().state.lifecycle).toBe('SELECTED');
  expect(effects).toEqual(['set 1 1500 ON', 'cancel 1', 'stop']);
  dispatch({ type: 'PRESS_TRIGGER', direction: 'boarding' });
  expect(effects.at(-1)).toBe('set 2 1500 ON');
  expect(play).toHaveBeenCalledTimes(2);
  dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_2', state: 'OPEN' });
  expect(effects.slice(-2)).toEqual(['cancel 2', 'stop']);
  dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_2', state: 'CLOSED' });
  expect(effects.at(-1)).toBe('set 3 1500 ON');
  expect(play).toHaveBeenCalledTimes(3);
});

it('keeps subscribers synchronized and disposes cleanly even if stop throws', async () => {
  const { activate, dispatch, subscribe, getSnapshot, dispose } = setup(true);
  const states: string[] = [];
  subscribe(() => states.push(getSnapshot().state.lifecycle));
  activate();
  await Promise.resolve();
  expect(() => dispatch({ type: 'RESET_DEMO' })).not.toThrow();
  expect(states.at(-1)).toBe('READY');
  expect(getSnapshot().audioAvailability).toBe('Blocked');
  expect(() => dispose()).not.toThrow();
});

it('publishes each revision exactly once on synchronous play failure', async () => {
  const { play, subscribe, activate, getSnapshot } = setup();
  const revisions: number[] = [];
  subscribe(() => revisions.push(getSnapshot().revision));
  play.mockImplementationOnce(() => { throw new Error('blocked'); });
  activate();
  await Promise.resolve();
  expect(revisions).toEqual([1, 2, 3]);
  expect(getSnapshot().audioAvailability).toBe('Blocked');
});
