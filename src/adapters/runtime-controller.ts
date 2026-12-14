import type { Command, RuntimeCommandInput, RuntimeState } from '../domain/commands';
import type { M1Package } from '../domain/types';
import { createInitialState, reduceRuntime } from '../runtime/reducer';
import { createAudioAdapter, type AudioAdapter, type PlayResult } from './audio-adapter';
import { createTimerAdapter, type TimerAdapter } from './timer-adapter';

export interface RuntimeControllerSnapshot {
  readonly state: RuntimeState;
  readonly feedback?: string;
  readonly muted: boolean;
  readonly audioAvailability: 'NotAttempted' | 'Muted' | PlayResult;
  readonly revision: number;
}

export interface RuntimeController {
  dispatch(input: RuntimeCommandInput): void;
  setMuted(muted: boolean): void;
  getSnapshot(): RuntimeControllerSnapshot;
  subscribe(listener: () => void): () => void;
  dispose(): void;
}

interface Dependencies {
  now: () => number;
  timer: TimerAdapter;
  audio: AudioAdapter;
}

function immutable(state: RuntimeState): RuntimeState {
  if (Object.isFrozen(state)) return state;
  for (let i = state.events.length - 1; i >= 0 && !Object.isFrozen(state.events[i]); i--) {
    Object.freeze(state.events[i]);
  }
  Object.freeze(state.events);
  Object.freeze(state.doorStates);
  if (state.pendingTimer) Object.freeze(state.pendingTimer);
  return Object.freeze({ ...state, outputs: Object.freeze({ ...state.outputs }) });
}

export function createRuntimeController(pkg: M1Package, { now, timer, audio }: Dependencies): RuntimeController {
  const origin = now();
  let elapsedMs = 0;
  let disposed = false;
  let generation = 0;
  let availability: 'NotAttempted' | PlayResult = 'NotAttempted';
  const listeners = new Set<() => void>();
  let snapshot: RuntimeControllerSnapshot = Object.freeze({
    state: immutable(createInitialState(pkg, 'order-a', 'solo-3', 0, 1)),
    muted: false, audioAvailability: availability, revision: 0,
  });

  function update(changes: Partial<RuntimeControllerSnapshot>) {
    snapshot = Object.freeze({ ...snapshot, ...changes, revision: snapshot.revision + 1 });
  }
  function notify() {
    for (const listener of listeners) listener();
  }
  function stop() {
    generation++;
    try {
      audio.stop();
    } catch {
      availability = 'Blocked';
      if (!disposed && !snapshot.muted) update({ audioAvailability: availability });
    }
  }
  async function play() {
    if (snapshot.muted) return;
    const owner = ++generation;
    // Initiate play inside the user gesture. Report even a synchronous failure
    // after the state change has been published to all subscribers.
    let attempt: Promise<PlayResult>;
    try {
      attempt = audio.play();
    } catch {
      attempt = Promise.resolve('Blocked');
    }
    let result: PlayResult;
    try {
      result = await attempt;
    } catch {
      result = 'Blocked';
    }
    if (disposed || generation !== owner || availability === result) return;
    availability = result;
    update({ audioAvailability: result });
    notify();
  }

  function execute(command: Command) {
    if (disposed) return;
    const elapsed = now() - origin;
    if (Number.isFinite(elapsed)) elapsedMs = Math.max(elapsedMs, Math.floor(elapsed));
    const result = reduceRuntime(pkg, snapshot.state, { ...command, elapsedMs });
    if (result.state === snapshot.state && (!result.feedback || result.feedback === snapshot.feedback)) return;

    update({ state: immutable(result.state), feedback: result.feedback });
    for (const effect of result.effects) {
      switch (effect.type) {
        case 'SCHEDULE_BUZZER_TIMEOUT': {
          const { bindingId, timerToken, delayMs } = effect;
          timer.schedule(timerToken, delayMs, () => execute({ type: 'BUZZER_TIMEOUT', bindingId, timerToken }));
          break;
        }
        case 'CANCEL_BUZZER_TIMEOUT': timer.cancel(effect.timerToken); break;
        case 'START_AUDIO': void play(); break;
        case 'STOP_AUDIO': stop(); break;
      }
    }
    notify();
  }

  return {
    dispatch(input) {
      if ((input as Command).type === 'BUZZER_TIMEOUT') return;
      execute(input);
    },
    setMuted(muted) {
      if (disposed || snapshot.muted === muted) return;
      update({ muted, audioAvailability: muted ? 'Muted' : availability });
      if (muted) stop();
      else if (snapshot.state.outputs.buzzer === 'ON') void play();
      notify();
    },
    getSnapshot: () => snapshot,
    subscribe(listener) {
      if (!disposed) listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      timer.cancelAll();
      stop();
    },
  };
}

export function createBrowserRuntimeController(pkg: M1Package) {
  return createRuntimeController(pkg, {
    now: () => performance.now(), timer: createTimerAdapter(), audio: createAudioAdapter(),
  });
}
