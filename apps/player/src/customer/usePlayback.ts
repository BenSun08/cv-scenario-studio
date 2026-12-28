import { useEffect, useReducer, useRef, useState } from 'react';
import type { Customer, Operation } from '@cv/core';
import { DemoRun } from '@cv/scenario';
import { BuzzerOutput, type DeviceState } from '../buzzer';

export function usePlayback(order: Customer) {
  const current = useRef<DemoRun | null>(null);
  current.current ??= new DemoRun(order);
  const [device, setDevice] = useState<DeviceState>('ready');
  const enabled = useRef(true);
  const media = useRef<HTMLAudioElement>(null);
  const output = useRef<BuzzerOutput | null>(null);
  const time = useRef(0);
  const [, invalidate] = useReducer((n: number) => n + 1, 0);
  const halted = useRef(false);
  const fault = halted.current;

  function interrupt() {
    halted.current = true;
    current.current?.pause();
    output.current?.dispose();
    invalidate();
  }

  function sync(run: DemoRun) {
    output.current?.sync(run.engine, run.frozen, enabled.current);
  }
  function move(now: number, actions: Operation[] = []) {
    const run = current.current!;
    const delta = Math.max(0, Math.floor(now - time.current));
    time.current += delta;
    if (halted.current || run.frozen || !delta && !actions.length) return;
    const { engine } = run;
    const redraw = run.status === 'running' || run.status === 'interval' || engine.next !== undefined ||
      engine.requests.length > 0 || actions.length > 0;
    try {
      const target = run.now + delta;
      const round = run.round;
      run.advance(target, actions);
      // The scorer stops exactly at the last observation. Continue any
      // residual door or lamp motion through the remainder of this frame.
      if (run.status === 'done' && round === run.round && run.now < target) run.advance(target);
      sync(run);
    } catch {
      interrupt();
    }
    if (redraw) invalidate();
  }
  useEffect(() => {
    time.current = performance.now();
    const audio = new BuzzerOutput(media.current!, setDevice);
    output.current = audio;
    let frame: number;
    const tick = (now: number) => { move(now); frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); audio.dispose(); output.current = null; };
  }, []);

  const run = current.current;
  const locked = fault || run.frozen || run.mode === 'auto' && (run.status === 'running' || run.status === 'interval');
  function change(fn: (session: DemoRun) => void) {
    move(performance.now());
    if (halted.current) return;
    try {
      fn(current.current!);
      time.current = performance.now();
      sync(current.current!);
      invalidate();
    } catch { interrupt(); }
  }
  function start(id?: string, guided = false, loop = false) {
    try {
      current.current = new DemoRun(current.current!.engine.order, id, guided ? 'guided' : 'auto');
      current.current.loop = loop && !guided;
      current.current.advance(0);
      halted.current = false;
      time.current = performance.now();
      sync(current.current);
      invalidate();
    } catch { interrupt(); }
  }
  function send(command: Operation) { if (!locked) move(performance.now(), [command]); }
  function toggleSound() { change(() => { enabled.current = !enabled.current; }); }
  return { run, engine: run.engine, send, start, change, locked, media, device, toggleSound, enabled: enabled.current, fault };
}
export type Playback = ReturnType<typeof usePlayback>;
