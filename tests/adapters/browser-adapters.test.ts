import { afterEach, expect, it, vi } from 'vitest';
import { createAudioAdapter } from '../../src/adapters/audio-adapter';
import { createTimerAdapter } from '../../src/adapters/timer-adapter';
import { createBrowserRuntimeController } from '../../src/adapters/runtime-controller';
import { deferred } from './deferred';
import { pkg } from '../runtime/helpers';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('uses an embedded loop, pauses a cleared attempt even on late start and isolates the new player', async () => {
  class Player {
    loop = false;
    paused = true;
    ready = deferred<void>();
    constructor(readonly src: string) { players.push(this); }
    play() { return this.ready.promise.then(() => { this.paused = false; }); }
    pause() { this.paused = true; }
  }
  const players: Player[] = [];
  vi.stubGlobal('Audio', Player);
  const audio = createAudioAdapter();
  const old = audio.play();
  const first = players[0]!;
  expect(first.src).toMatch(/^data:audio\/[^;]+;base64,UklGR/);
  expect(first.loop).toBe(true);
  audio.stop();
  const active = audio.play();
  players[1]!.ready.resolve();
  expect(await active).toBe('Available');
  first.ready.resolve();
  await old;
  expect(first.paused).toBe(true);
  expect(players[1]!.paused).toBe(false);
  audio.stop();
  audio.stop();
  expect(players[1]!.paused).toBe(true);
});

it('reports a denied play promise and unsupported audio without throwing', async () => {
  vi.stubGlobal('Audio', class {
    async play() { throw new Error('permission denied'); }
    pause() {}
  });
  const audio = createAudioAdapter();
  expect(await audio.play()).toBe('Blocked');
  vi.stubGlobal('Audio', undefined);
  expect(await audio.play()).toBe('Blocked');
});

it('cancels only the owning timeout and tolerates repeated cleanup', () => {
  vi.useFakeTimers();
  const timer = createTimerAdapter();
  const calls: number[] = [];
  timer.schedule(11, 100, () => calls.push(11));
  timer.schedule(12, 50, () => calls.push(12));
  timer.cancel(11);
  timer.cancel(11);
  vi.advanceTimersByTime(100);
  expect(calls).toEqual([12]);
  timer.schedule(13, 1500, () => calls.push(13));
  timer.cancelAll();
  timer.cancelAll();
  expect(vi.getTimerCount()).toBe(0);
  vi.runAllTimers();
  expect(calls).toEqual([12]);
});

it('owns exactly 1500 ms across rapid Door 2 edges, muted intervals and component cleanup', () => {
  vi.useFakeTimers();
  const c = createBrowserRuntimeController(pkg);
  c.setMuted(true);
  const press = () => c.dispatch({ type: 'PRESS_TRIGGER', direction: 'boarding' });
  c.dispatch({ type: 'SELECT_REQUEST', bindingId: 'order-a-wheelchair' });
  press();
  vi.advanceTimersByTime(1200);
  for (let i = 0; i < 25; i++) {
    c.dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_2', state: 'OPEN' });
    expect(vi.getTimerCount()).toBe(0);
    c.dispatch({ type: 'SET_DOOR_STATE', doorId: 'DOOR_2', state: 'CLOSED' });
  }
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(1499);
  expect(c.getSnapshot().state.outputs.buzzer).toBe('ON');
  vi.advanceTimersByTime(1);
  expect(c.getSnapshot().state.outputs.buzzer).toBe('OFF');
  expect(c.getSnapshot().state.events.filter(e => e.type === 'BUZZER_TIMEOUT')).toHaveLength(1);
  c.dispatch({ type: 'RESET_FUNCTION' });
  press();
  c.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
